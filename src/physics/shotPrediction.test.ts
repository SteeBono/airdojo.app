// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { ARENA } from './arenaGeometry'
import { ZERO_CAR_CONTROLS } from './engine'
import { InterceptionPrediction, INTERCEPTION_POINTS } from './interceptionPrediction'
import { formatShotForecast, goalCrossing } from './shotPrediction'
import { TELEMETRY_FLOATS_PER_CAR } from './telemetry'

const options = { predictShot: true, infiniteBoost: true, dodgeDeadzone: 0.5 }
const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1]
const path = () => new Float32Array(INTERCEPTION_POINTS * 3)
function vehicle(y = 0) {
  const car = new Float32Array(TELEMETRY_FLOATS_PER_CAR)
  car.set([0, y, 17, 0, 1, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 100])
  return car
}
function ball(x: number, y: number, z: number, vy: number, vz = 0) {
  return new Float32Array([x, y, z, ...identity, 0, vy, vz, 0, 0, 0])
}

describe('goal line', () => {
  for (const sign of [-1, 1]) {
    it(`requires a full outward crossing and interpolates the entry on side ${sign}`, () => {
      const line = ARENA.halfLength
      const threshold = line + 91
      const check = (a: number, b: number) =>
        goalCrossing(0, sign * a, 190, 20, sign * b, 210, 91, 120, 120)
      expect(check(line - 10, line + 30)).toBeNull()
      expect(check(line + 30, threshold)).toBeNull()
      expect(check(threshold + 2, threshold + 4)).toBeNull()
      expect(check(threshold + 2, line - 20)).toBeNull()
      const goal = check(threshold - 10, threshold + 10)
      expect(goal?.outcome).toBe(sign > 0 ? 'Goal' : 'Own Goal')
      expect(goal?.point).toEqual([10, sign * line, 200])
      expect(goal?.seconds).toBeCloseTo(119.5 / 120)
    })
  }
  it('rejects crossings outside the mouth including the rounded corners', () => {
    for (const [x, z] of [
      [900, 200],
      [0, 650],
      [0, -5],
      [890, 630],
    ] as const)
      expect(goalCrossing(x, 5200, z, x, 5230, z, 91, 1, 120)).toBeNull()
  })
  it('distinguishes a miss within the horizon from an own goal and converts speed', () => {
    expect(formatShotForecast({ goal: null, postTouchSpeedUU: 1000 }, 2)).toBe(
      'No Goal within 2 s · after touch 36 km/h',
    )
    expect(
      formatShotForecast(
        {
          goal: { outcome: 'Own Goal', seconds: 0.456, point: [0, -5120, 200] },
          postTouchSpeedUU: null,
        },
        2,
      ),
    ).toBe('Own Goal in 0.46 s')
  })
})

describe('coupled shot forecast with RocketSim', () => {
  it('detects shots already in flight, rebounds and misses, with no stale result', async () => {
    const predictor = await InterceptionPrediction.create()
    try {
      const positions = path()
      const run = (state: Float32Array) =>
        predictor.predict(vehicle(), state, ZERO_CAR_CONTROLS, options, positions).shot!
      for (const sign of [1, -1]) {
        const direct = run(ball(120, sign * 4200, 300, sign * 2000))
        expect(direct.goal?.outcome).toBe(sign === 1 ? 'Goal' : 'Own Goal')
        expect(direct.goal?.point[0]).toBeCloseTo(120, 1)
        expect(direct.goal?.seconds).toBeGreaterThan(0.5)
        expect(direct.goal?.seconds).toBeLessThan(0.55)
        expect(direct.postTouchSpeedUU).toBeNull()
        const bounce = run(ball(0, sign * 3700, 280, sign * 1800, -850))
        expect(bounce.goal?.outcome).toBe(sign === 1 ? 'Goal' : 'Own Goal')
        expect(positions[3 * 12 + 2]!).toBeGreaterThan(positions[3 * 6 + 2]!)
        expect(run(ball(890, sign * 4400, 250, sign * 2100)).goal).toBeNull()
        expect(run(ball(0, sign * 4300, 800, sign * 2200)).goal).toBeNull()
        expect(run(ball(0, sign * 5300, 250, sign * 200)).goal).toBeNull()
        expect(run(ball(0, sign * 2000, 200, sign * 300)).goal).toBeNull()
      }
    } finally {
      predictor.dispose()
    }
  })

  it('measures outgoing speed, preserves the interception path and scores after the touch', async () => {
    const predictor = await InterceptionPrediction.create()
    try {
      const car = vehicle(3300)
      car[13] = 1400
      const initialBall = ball(0, 3950, 94, 0)
      const input = { ...ZERO_CAR_CONTROLS, throttle: 1 }
      const original = path(),
        coupled = path()
      const base = predictor.predict(
        car,
        initialBall,
        input,
        { ...options, predictShot: false },
        original,
      )
      const next = predictor.predict(car, initialBall, input, options, coupled)
      expect(base.shot).toBeNull()
      expect(next.contactSeconds).toBeGreaterThan(0)
      expect(next.shot?.goal?.outcome).toBe('Goal')
      expect(next.shot!.goal!.seconds).toBeGreaterThan(next.contactSeconds!)
      expect(next.shot?.postTouchSpeedUU).toBeGreaterThan(1000)
      expect(next.contactSeconds).toBe(base.contactSeconds)
      expect(next.firstPostContactSample).toBe(base.firstPostContactSample)
      expect(coupled).toEqual(original)
    } finally {
      predictor.dispose()
    }
  })
})
