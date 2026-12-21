// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { ZERO_CAR_CONTROLS } from './engine'
import { BallPrediction } from './ballPrediction'
import { VehiclePrediction } from './vehiclePrediction'
import { InterceptionPrediction } from './interceptionPrediction'
import { predictionPoints } from './predictionSampling'
import { TELEMETRY_FLOATS_PER_CAR } from './telemetry'

describe('configurable prediction duration', () => {
  it('uses the seed and 30 points per second with bounded settings', () => {
    for (const seconds of [0, 0.5, 1.3, 4, NaN, Infinity])
      expect(() => predictionPoints(seconds)).toThrow()
    expect([1, 1.5, 2, 2.5, 3].map(predictionPoints)).toEqual([31, 46, 61, 76, 91])
  })
  it('truncates the simulation and goal forecast together while preserving earlier points', async () => {
    const ball = await BallPrediction.create()
    const vehicle = await VehiclePrediction.create()
    const coupled = await InterceptionPrediction.create()
    try {
      const car = new Float32Array(TELEMETRY_FLOATS_PER_CAR)
      car.set([0, 0, 17, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 100])
      const state = new Float32Array([0, 3000, 95, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1100, 0, 0, 0, 0])
      function run(seconds: number) {
        const options = { seconds, predictShot: true, infiniteBoost: true, dodgeDeadzone: 0.5 }
        const buffer = () => new Float32Array(predictionPoints(seconds) * 3)
        const paths = { ball: buffer(), car: buffer(), coupled: buffer() }
        ball.predict(state, paths.ball, seconds)
        vehicle.predict('current', car, { ...ZERO_CAR_CONTROLS, throttle: 1 }, options, paths.car)
        const prediction = coupled.predict(car, state, ZERO_CAR_CONTROLS, options, paths.coupled)
        return { paths, prediction }
      }
      const longest = run(3)
      expect(longest.prediction.shot?.goal?.outcome).toBe('Goal')
      for (const seconds of [1, 1.5, 2, 2.5]) {
        const { paths, prediction } = run(seconds)
        expect(prediction.firstPostContactSample).toBe(predictionPoints(seconds))
        if (seconds <= 1.5) expect(prediction.shot?.goal).toBeNull()
        for (const key of ['ball', 'car', 'coupled'] as const)
          expect(paths[key]).toEqual(longest.paths[key].slice(0, paths[key].length))
      }
    } finally {
      coupled.dispose()
      vehicle.dispose()
      ball.dispose()
    }
  })
})
