import { describe, expect, it } from 'vitest'
import { Object3D } from 'three'
import { GoalHistory, REPLAY_HZ } from './goalReplay'
import { UU_TO_SCENE as u, type AirDojoRigidBodyState } from './coordinates'
import { ARENA } from './arenaGeometry'

const radius = 91.25 * u
const line = ARENA.halfLength + radius / u
function pose(y: number, x = 0, z = 120): AirDojoRigidBodyState {
  return {
    position: [x * u, z * u, -y * u],
    orientation: { quaternion: [0, 0, 0, 1] },
    linearVelocity: [0, 0, -2000 * u],
    angularVelocity: [0, 0, 0],
  }
}
describe('Free Play goal replay', () => {
  it.each([1, -1])('requires a complete crossing on side %i and records a single goal', (sign) => {
    const history = new GoalHistory()
    const push = (y: number) => history.record(pose(20), pose(sign * y), 0, 1, radius, 5)
    expect(push(line - 100)).toBeNull()
    expect(push(line - 1)).toBeNull()
    expect(push(line + 1)).toMatchObject({
      outcome: sign > 0 ? 'Goal' : 'Own Goal',
      speedKmh: 72,
      seconds: 2 / REPLAY_HZ,
    })
    expect(push(line - 1)).toBeNull()
    expect(push(line + 1)).toBeNull()
    history.clear()
    expect(push(line - 1)).toBeNull()
    expect(push(line + 1)).not.toBeNull()
  })
  it('ignores teleports, respawns, kickoffs inside a net, reverse crossings and disabled replays', () => {
    const history = new GoalHistory()
    const push = (y: number, car: number, ball: number, seconds = 5) =>
      history.record(pose(10), pose(y), car, ball, radius, seconds)
    expect(push(line + 1, 0, 0)).toBeNull()
    expect(push(line - 1, 0, 0)).toBeNull()
    expect(push(line + 1, 0, 1)).toBeNull()
    expect(push(line - 1, 0, 1)).toBeNull()
    expect(push(line + 1, 1, 1)).toBeNull()
    expect(push(line - 1, 1, 1)).toBeNull()
    expect(push(line + 1, 1, 1, 0)).toBeNull()
    expect(push(line + 1, 1, 1)).toBeNull()
  })
  it.each([
    [1000, 120],
    [0, 700],
  ])('rejects a miss through x=%i z=%i', (x, z) => {
    const history = new GoalHistory()
    history.record(pose(0), pose(line - 10, x, z), 0, 0, radius, 5)
    expect(history.record(pose(0), pose(line + 10, x, z), 0, 0, radius, 5)).toBeNull()
  })
  it.each([1, 5, 10])('keeps the most recent %i seconds when the buffer wraps', (duration) => {
    const history = new GoalHistory(),
      car = new Object3D(),
      ball = new Object3D()
    for (let i = 0; i < 2600; i++) history.record(pose(i), pose(i), 0, 0, radius, duration)
    const clip = history.record(pose(2600), pose(line + 12), 0, 0, radius, duration)
    expect(clip?.seconds).toBe(duration)
    history.sample(0, car, ball)
    expect(car.position.z).toBeCloseTo(-(2600 - duration * REPLAY_HZ) * u)
    history.sample(duration - 0.5 / REPLAY_HZ, car, ball)
    expect(car.position.z).toBeCloseTo(-2599.5 * u)
    history.sample(duration + 1, car, ball)
    expect(ball.position.z).toBeCloseTo(-(line + 12) * u)
  })
  it('interpolates recorded rotations independently from the live body', () => {
    const history = new GoalHistory(),
      car = new Object3D(),
      ball = new Object3D()
    history.record(pose(0), pose(line - 20), 0, 0, radius, 5)
    const state = pose(line + 20)
    state.orientation.quaternion = [0, 1, 0, 0]
    history.record(pose(10), state, 0, 0, radius, 5)
    state.orientation.quaternion = [0, 0, 0, 1]
    history.sample(0.5 / REPLAY_HZ, car, ball)
    expect(ball.quaternion.y).toBeCloseTo(Math.SQRT1_2)
    expect(car.quaternion.w).toBeCloseTo(1)
  })
})

describe('live follow-through', () => {
  it.each([0.5, 2, 4])('waits %i seconds once, preserving the shot and the entry', (delay) => {
    const history = new GoalHistory()
    const push = (i: number) =>
      history.record(pose(i), pose(i < 0 ? 0 : line + i + 1), 0, 1, radius, 10, delay)
    for (let i = -1800; i < delay * REPLAY_HZ; i++) expect(push(i)).toBeNull()
    const clip = push(delay * REPLAY_HZ)
    const follow = Math.min(0.65, delay)
    expect(clip).toMatchObject({ seconds: 10, followSeconds: follow, outcome: 'Goal' })
    const car = new Object3D(),
      ball = new Object3D()
    history.sample(0, car, ball)
    expect(car.position.z).toBeCloseTo(10 * REPLAY_HZ * u)
    history.sample(10, car, ball)
    expect(ball.position.z).toBeCloseTo(-(line + 1) * u)
    history.sample(10 + follow, car, ball)
    expect(ball.position.z).toBeCloseTo(-(line + 1 + follow * REPLAY_HZ) * u)
    expect(push(0)).toBeNull()
  })
  it.each(['reset', 'placement', 'disabled'])('cancels a pending replay on %s', (action) => {
    const history = new GoalHistory()
    history.record(pose(0), pose(0), 0, 0, radius, 5, 2)
    expect(history.record(pose(0), pose(line + 1), 0, 0, radius, 5, 2)).toBeNull()
    if (action === 'reset') history.clear()
    const serial = action === 'placement' ? 1 : 0
    for (let i = 0; i < 300; i++) {
      const seconds = action === 'disabled' && i === 0 ? 0 : 5
      expect(history.record(pose(0), pose(0), 0, serial, radius, seconds, 2)).toBeNull()
    }
    expect(history.record(pose(0), pose(-line - 1), 0, serial, radius, 5, 0)?.outcome).toBe(
      'Own Goal',
    )
  })
})
