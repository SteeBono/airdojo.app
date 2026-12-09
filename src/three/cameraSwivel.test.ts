
import { describe, expect, it } from 'vitest'
import {
  INITIAL_SWIVEL_STATE,
  MAX_AZIMUTH_RAD,
  MAX_ELEVATION_UP_RAD,
  MAX_ELEVATION_DOWN_RAD,
  normalizeAngle,
  updateSwivel,
  type SwivelInput,
  type SwivelState,
} from './cameraSwivel'

const BASE_INPUT: SwivelInput = {
  stickX: 0,
  stickY: 0,
  swivelSpeed: 5,
  transitionSpeed: 1.2,
  invertSwivel: false,
  dtSec: 1 / 60,
}

function simulate(
  initialState: SwivelState,
  input: Partial<SwivelInput> = {},
  frames = 600,
): SwivelState {
  let state = { ...initialState }

  for (let i = 0; i < frames; i++) {
    state = updateSwivel(state, {
      ...BASE_INPUT,
      ...input,
    })
  }

  return state
}

describe('updateSwivel', () => {
  it('moves azimuth toward the right target when the stick is held right', () => {
    const next = updateSwivel(INITIAL_SWIVEL_STATE, {
      ...BASE_INPUT,
      stickX: 1,
    })

    expect(next.azimuthOffsetRad).toBeGreaterThan(0)
    expect(next.azimuthOffsetRad).toBeLessThan(MAX_AZIMUTH_RAD)
    expect(next.azimuthVelocity).toBeGreaterThan(0)
  })

  it('converges to the maximum right azimuth without accumulating indefinitely', () => {
    const state = simulate(INITIAL_SWIVEL_STATE, {
      stickX: 1,
    })

    expect(state.azimuthOffsetRad).toBeCloseTo(MAX_AZIMUTH_RAD, 5)
    expect(state.azimuthVelocity).toBeCloseTo(0, 5)
  })

  it('converges to the maximum left azimuth', () => {
    const state = simulate(INITIAL_SWIVEL_STATE, {
      stickX: -1,
    })

    expect(state.azimuthOffsetRad).toBeCloseTo(-MAX_AZIMUTH_RAD, 5)
    expect(state.azimuthVelocity).toBeCloseTo(0, 5)
  })

  it('maps partial stick deflection to a proportional target angle', () => {
    const state = simulate(INITIAL_SWIVEL_STATE, {
      stickX: 0.5,
    })

    expect(state.azimuthOffsetRad).toBeCloseTo(MAX_AZIMUTH_RAD * 0.5, 5)
  })

  it('converges to the maximum upward elevation', () => {
    const state = simulate(INITIAL_SWIVEL_STATE, {
      stickY: -1,
    })

    expect(state.elevationOffsetRad).toBeCloseTo(MAX_ELEVATION_UP_RAD, 5)
    expect(state.elevationVelocity).toBeCloseTo(0, 5)
  })

  it('converges to the maximum downward elevation', () => {
    const state = simulate(INITIAL_SWIVEL_STATE, {
      stickY: 1,
    })

    expect(state.elevationOffsetRad).toBeCloseTo(-MAX_ELEVATION_DOWN_RAD, 5)
    expect(state.elevationVelocity).toBeCloseTo(0, 5)
  })

  it('clamps stick input outside the valid range', () => {
    const state = simulate(INITIAL_SWIVEL_STATE, {
      stickX: 2,
      stickY: -2,
    })

    expect(state.azimuthOffsetRad).toBeCloseTo(MAX_AZIMUTH_RAD, 5)
    expect(state.elevationOffsetRad).toBeCloseTo(MAX_ELEVATION_UP_RAD, 5)
  })

  it('invertSwivel flips the vertical axis only, not horizontal', () => {
    const normal = simulate(INITIAL_SWIVEL_STATE, {
      stickX: 1,
      stickY: 1,
    })

    const inverted = simulate(INITIAL_SWIVEL_STATE, {
      stickX: 1,
      stickY: 1,
      invertSwivel: true,
    })

    expect(inverted.azimuthOffsetRad).toBeCloseTo(
      normal.azimuthOffsetRad,
      10,
    )

    expect(normal.elevationOffsetRad).toBeCloseTo(
      -MAX_ELEVATION_DOWN_RAD,
      5,
    )

    expect(inverted.elevationOffsetRad).toBeCloseTo(
      MAX_ELEVATION_UP_RAD,
      5,
    )
  })

  it('smoothly returns toward center once the stick is released', () => {
    const initialState: SwivelState = {
      ...INITIAL_SWIVEL_STATE,
      azimuthOffsetRad: 1,
      elevationOffsetRad: 0.5,
    }

    const next = updateSwivel(initialState, BASE_INPUT)

    expect(next.azimuthOffsetRad).toBeLessThan(1)
    expect(next.azimuthOffsetRad).toBeGreaterThan(0)

    expect(next.elevationOffsetRad).toBeLessThan(0.5)
    expect(next.elevationOffsetRad).toBeGreaterThan(0)

    const state = simulate(next)

    expect(state.azimuthOffsetRad).toBeCloseTo(0, 5)
    expect(state.elevationOffsetRad).toBeCloseTo(0, 5)
    expect(state.azimuthVelocity).toBeCloseTo(0, 5)
    expect(state.elevationVelocity).toBeCloseTo(0, 5)
  })

  it('return-to-center is frame-rate independent', () => {
    const initialState: SwivelState = {
      ...INITIAL_SWIVEL_STATE,
      azimuthOffsetRad: 1,
      elevationOffsetRad: 0.5,
    }

    const fine = simulate(initialState, {
      dtSec: 1 / 120,
    }, 120)

    const coarse = simulate(initialState, {
      dtSec: 1 / 30,
    }, 30)

    expect(coarse.azimuthOffsetRad).toBeCloseTo(
      fine.azimuthOffsetRad,
      10,
    )

    expect(coarse.elevationOffsetRad).toBeCloseTo(
      fine.elevationOffsetRad,
      10,
    )
  })

  it('responds faster with a higher swivel speed', () => {
    const slow = updateSwivel(INITIAL_SWIVEL_STATE, {
      ...BASE_INPUT,
      stickX: 1,
      swivelSpeed: 2,
    })

    const fast = updateSwivel(INITIAL_SWIVEL_STATE, {
      ...BASE_INPUT,
      stickX: 1,
      swivelSpeed: 10,
    })

    expect(fast.azimuthOffsetRad).toBeGreaterThan(
      slow.azimuthOffsetRad,
    )
  })

  it('ignores stick input below the released threshold', () => {
    const next = updateSwivel(INITIAL_SWIVEL_STATE, {
      ...BASE_INPUT,
      stickX: 0.0001,
      stickY: 0.0001,
    })

    expect(next).toEqual(INITIAL_SWIVEL_STATE)
  })

  it('does not move when the stick is centered', () => {
    const next = updateSwivel(INITIAL_SWIVEL_STATE, BASE_INPUT)

    expect(next).toEqual(INITIAL_SWIVEL_STATE)
  })

  it('preserves state when no time has elapsed', () => {
    const initialState: SwivelState = {
      azimuthOffsetRad: 1,
      elevationOffsetRad: 0.5,
      azimuthVelocity: 0.2,
      elevationVelocity: 0.1,
    }

    const next = updateSwivel(initialState, {
      ...BASE_INPUT,
      dtSec: 0,
    })

    expect(next).toEqual(initialState)
  })
})

describe('normalizeAngle', () => {
  it('wraps angles into (-PI, PI]', () => {
    expect(normalizeAngle(0)).toBeCloseTo(0)
    expect(normalizeAngle(Math.PI * 2)).toBeCloseTo(0, 5)
    expect(normalizeAngle(Math.PI * 3)).toBeCloseTo(Math.PI, 5)
    expect(normalizeAngle(-Math.PI * 1.5)).toBeCloseTo(Math.PI * 0.5, 5)
    expect(normalizeAngle(-Math.PI)).toBeCloseTo(Math.PI, 5)
  })
})
