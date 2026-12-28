import { describe, expect, it } from 'vitest'
import { Group, PerspectiveCamera, Vector3 } from 'three'
import type { AirDojoRigidBodyState } from '@/physics/coordinates'
import { GoalHistory, REPLAY_HZ } from '@/physics/goalReplay'

function body(z: number): AirDojoRigidBodyState {
  return {
    position: [0, 0.5, z],
    orientation: { quaternion: [0, 0, 0, 1] },
    linearVelocity: [0, 0, 0],
    angularVelocity: [0, 0, 0],
  }
}

function session() {
  const history = new GoalHistory()
  const camera = new PerspectiveCamera(60, 16 / 9)
  const car = new Group(),
    ball = new Group()
  const record = (z: number, scored = false, delay = 0) =>
    history.record(body(z), body(scored ? -113 : 0), 0, 0, 2, 5, delay)
  function frame(z: number, distance: number, yaw: number, fov: number) {
    // The displayed car can trail the simulation by part of a tick.
    car.position.set(0, 0.5, z + 0.1)
    camera.position.copy(car.position).add(new Vector3(0, 2, distance))
    camera.rotation.set(0, yaw, 0)
    camera.fov = fov
    history.captureView(camera, car)
  }
  const sample = (tick: number) => history.sample(tick / REPLAY_HZ, car, ball, camera)
  return { history, car, camera, record, frame, sample }
}

describe('replaying the player view', () => {
  it('uses the displayed offset, look direction and vertical FOV across frames with multiple ticks', () => {
    const { car, camera, record, frame, sample } = session()
    record(10)
    frame(10, 6, 0, 70)
    record(8)
    record(6, true)
    frame(6, 8, Math.PI / 2, 90)
    camera.aspect = 1
    sample(1)
    expect(car.position.z).toBeCloseTo(8)
    expect(camera.position.z).toBeCloseTo(15)
    expect(camera.position.y).toBeCloseTo(2.5)
    expect(camera.rotation.y).toBeCloseTo(Math.PI / 4)
    expect(camera.fov).toBeCloseTo(80)
    expect(camera.projectionMatrix.elements[0]).toBeCloseTo(1 / Math.tan((40 * Math.PI) / 180))
    sample(1.5)
    expect(camera.position.z - car.position.z).toBeCloseTo(7.5)
    expect(camera.fov).toBeCloseTo(85)
  })
  it('never interpolates through the vehicle at a rear view cut', () => {
    const { camera, car, record, frame, sample } = session()
    record(12)
    frame(12, 6, 0, 70)
    record(11, true)
    frame(11, -6, Math.PI, 70)
    sample(0.5)
    expect(camera.position.z - car.position.z).toBeCloseTo(6)
    sample(1)
    expect(camera.position.z - car.position.z).toBeCloseTo(-6)
  })
  it('retains the launch camera and ignores later views once the recorded tail ends', () => {
    const { camera, record, frame, sample } = session()
    record(0)
    frame(0, 6, 0, 70)
    record(-1, true, 2)
    frame(-1, 7, 0.5, 75)
    for (let i = 1; i <= 240; i++) {
      record(i, true, 2)
      frame(i, 8, 0.3, 70 + i / 10)
    }
    sample(1)
    expect(camera.fov).toBeCloseTo(75)
    sample(79)
    expect(camera.fov).toBeCloseTo(77.8)
  })
  it('keeps the correct start after the ring wraps and discards stale views on reset', () => {
    const { camera, history, record, frame, sample } = session()
    for (let i = 0; i <= 1500; i++) {
      record(i, i === 1500)
      frame(i, 8, 0, 60 + i / 100)
    }
    sample(0)
    expect(camera.fov).toBeCloseTo(69)
    history.clear()
    record(0)
    record(1, true)
    frame(1, 7, 0, 90)
    sample(0)
    expect(camera.fov).toBe(90)
  })
})
