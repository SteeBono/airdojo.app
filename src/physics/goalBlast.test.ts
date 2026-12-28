// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { Group } from 'three'
import { PhysicsWorldController } from '@/vehicle/PhysicsWorldController'
import { createBallRuntime } from '@/vehicle/ballRuntime'
import { DEFAULT_PRACTICE_SETTINGS } from '@/state/settings/settingsDefaults'
import { normalizePracticeSettings } from '@/state/settings/settingsValidation'
import { goalBlast } from './goalBlast'
import { UU_TO_SCENE as u, type AirDojoRigidBodyState } from './coordinates'
import { GoalHistory } from './goalReplay'

function body(z: number): AirDojoRigidBodyState {
  return {
    position: [0, 2, z],
    orientation: { quaternion: [0, 0, 0, 1] },
    linearVelocity: [0, 0, 0],
    angularVelocity: [0, 0, 0],
  }
}

describe('Free Play goal effects', () => {
  it.each([1, -1])('launches out of the net on side %i and decays at distance', (side) => {
    const origin: [number, number, number] = [0, 2, -side * 5215 * u]
    const goal = { origin, outcome: side === 1 ? ('Goal' as const) : ('Own Goal' as const) }
    const inside: AirDojoRigidBodyState = {
      ...body(origin[2] - side * 4),
      linearVelocity: [0, 0, -side * 2300 * u],
    }
    const close = goalBlast(inside, goal)
    const far = goalBlast(body(0), goal)
    expect(close.position).toEqual(inside.position)
    expect(close.linearVelocity[2] * side).toBeGreaterThan(30)
    expect(close.linearVelocity[1]).toBeGreaterThan(10)
    expect(Math.abs(close.linearVelocity[2])).toBeGreaterThan(Math.abs(far.linearVelocity[2]))
    expect(Math.hypot(...close.linearVelocity)).toBeLessThan(2300 * u)
  })
  it('migrates the old Off profile without losing the duration on the next toggle', () => {
    const old = normalizePracticeSettings(DEFAULT_PRACTICE_SETTINGS, { goalReplaySeconds: 0 })
    expect(old).toMatchObject({ goalReplayEnabled: false, goalReplaySeconds: 5 })
    const saved = normalizePracticeSettings(old, { goalReplaySeconds: 9, goalReplayEnabled: true })
    const off = normalizePracticeSettings(saved, { goalReplayEnabled: false })
    expect(normalizePracticeSettings(off, { goalReplayEnabled: true })).toEqual(saved)
  })
  it('starts once on crossing, records the launch, then clears on restart', () => {
    const h = new GoalHistory()
    const car = body(-100),
      ball = body(-113)
    h.record(car, body(-110), 0, 0, 91 * u, 5, 2)
    expect(h.record(car, ball, 0, 0, 91 * u, 5, 2)).toBeNull()
    const goal = h.celebration
    expect(goal?.origin).toEqual(ball.position)
    for (let i = 1; i < 240; i++) {
      expect(h.record(body(-100 + i / 10), ball, 0, 0, 91 * u, 5, 2)).toBeNull()
      expect(h.celebration).toBe(goal)
    }
    expect(h.record(car, ball, 0, 0, 91 * u, 5, 2)).toBe(goal)
    const recorded = new Group()
    h.sample(61 / 120, recorded, new Group())
    expect(recorded.position.z).toBeCloseTo(-94)
    h.clear()
    expect(h.celebration).toBeNull()
    expect(h.celebrationSeconds).toBe(0)
  })
  it('removes the native body and resumes ball ticks only at kickoff', async () => {
    const world = new PhysicsWorldController()
    try {
      world.recreate({ tickRate: 120, ballEnabled: true, arenaGeometry: true })
      await new Promise<void>((resolve, reject) => {
        const poll = () =>
          world.initializationError
            ? reject(world.initializationError)
            : world.isReady
              ? resolve()
              : setTimeout(poll, 5)
        poll()
      })
      const engine = world.getEngine()!
      let ticks = 0
      world.setBallFrameOptions({
        runtime: createBallRuntime(),
        groupRef: { current: new Group() },
        onTick: () => {
          ticks++
        },
      })
      world.tickFrame(0, true, 1, false)
      for (let n = 0; n < 4; n++) {
        world.suspendBallUntilReset()
        expect(engine.isBallEnabled()).toBe(false)
        const frozen = ticks
        world.tickFrame(n * 80 + 40, true, 1, false)
        expect(ticks).toBe(frozen)
        world.resetBall()
        expect(engine.isBallEnabled()).toBe(true)
        expect(engine.getBallTelemetry().position[2]).toBeCloseTo(0)
        world.tickFrame(n * 80 + 80, true, 1, false)
        expect(ticks).toBeGreaterThan(frozen)
      }
    } finally {
      world.dispose()
    }
  }, 30000)
})
