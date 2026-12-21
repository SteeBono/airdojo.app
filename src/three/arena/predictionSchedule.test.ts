import { describe, expect, it } from 'vitest'
import { ZERO_CAR_CONTROLS } from '@/physics/engine'
import { VEHICLE_PREDICTION_INTERVAL_MS } from '@/physics/vehiclePrediction'
import { INTERCEPTION_INTERVAL_MS } from '@/physics/interceptionPrediction'
import { BALL_PREDICTION_INTERVAL_MS } from '@/physics/ballPrediction'
import { FRAME_PRIORITIES } from '../framePriorities'
import { hasNeutralControls, PredictionSchedule } from './predictionSchedule'

describe('prediction scheduling', () => {
  it.each([30, 60, 120, 144])('keeps the expensive forecasts apart at %i Hz', (fps) => {
    const schedule = new PredictionSchedule()
    const intervals = [
      VEHICLE_PREDICTION_INTERVAL_MS,
      INTERCEPTION_INTERVAL_MS,
      BALL_PREDICTION_INTERVAL_MS,
    ]
    const last = [-Infinity, -Infinity, -Infinity]
    const counts = [0, 0, 0]
    let overlaps = 0
    for (let frame = 0; frame < 6 * fps; frame++) {
      const now = (frame * 1000) / fps
      const runs = intervals.map((period, i) => {
        if (!schedule.claim(i === 2 ? 'ball' : 'car', now, 1 / fps, last[i]!, period, false))
          return false
        expect(now - last[i]!).toBeGreaterThanOrEqual(period - 1e-6)
        last[i] = now
        counts[i] = counts[i]! + 1
        return true
      })
      if (runs[0] && runs[1]) overlaps++
    }
    expect(overlaps).toBe(1) // initial snapshot only
    expect(counts[0]).toBeGreaterThanOrEqual(45)
    expect(counts[1]).toBeGreaterThanOrEqual(45)
    expect(counts[2]).toBeGreaterThanOrEqual(54)
    expect(FRAME_PRIORITIES.CAR_PREDICTIONS).toBeLessThan(FRAME_PRIORITIES.EFFECTS)
  })
  it('immediately refreshes on teleport, restart, clock reversal or resume', () => {
    const schedule = new PredictionSchedule()
    expect(schedule.claim('car', 125, 1 / 60, 0, 125, false)).toBe(true)
    expect(schedule.claim('car', 125, 1 / 60, 0, 125, false)).toBe(false)
    expect(schedule.claim('car', 125, 1 / 60, 124, 125, true)).toBe(true)
    expect(schedule.claim('ball', 125, 1 / 60, 124, 100, true)).toBe(true)
    expect(schedule.claim('car', 125, 1 / 60, 150, 125, false)).toBe(true)
    expect(schedule.claim('car', 125, 1 / 60, -Infinity, 125, false)).toBe(true)
  })
  it('defers a collision for at most one frame and never starves after a stall', () => {
    const schedule = new PredictionSchedule()
    for (const now of [130, 147, 300]) {
      const delta = now === 300 ? 0.153 : 0.017
      expect(schedule.claim('car', now, delta, now - 1, 125, true)).toBe(true)
      expect(schedule.claim('car', now, delta, now === 300 ? 170 : 0, 125, false)).toBe(now !== 130)
    }
  })
  it('keeps schedules independent across sessions and detaches the ball from a busy frame', () => {
    const a = new PredictionSchedule()
    expect(a.claim('car', 130, 0.016, 0, 125, false)).toBe(true)
    expect(a.claim('ball', 130, 0.016, 30, 100, false)).toBe(false)
    expect(new PredictionSchedule().claim('ball', 130, 0.016, 30, 100, false)).toBe(true)
    expect(a.claim('ball', 146, 0.016, 30, 100, false)).toBe(true)
  })
})
describe('comparison controls', () => {
  it('matches exact neutral inputs and ignores audio-only metadata', () => {
    expect(
      hasNeutralControls({
        ...ZERO_CAR_CONTROLS,
        steer: -0,
        acceleratePressed: true,
        reversePressed: true,
      }),
    ).toBe(true)
  })
  it.each(['throttle', 'steer', 'pitch', 'yaw', 'roll', 'jump', 'boost', 'handbrake'])(
    'keeps the second path for %s',
    (key) => {
      expect(
        hasNeutralControls({
          ...ZERO_CAR_CONTROLS,
          [key]: ['jump', 'boost', 'handbrake'].includes(key) ? true : 0.00001,
        }),
      ).toBe(false)
    },
  )
})
