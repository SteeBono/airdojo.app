import { describe, expect, it } from 'vitest'
import type { GamepadSnapshot } from '@/input/gamepad'
import { DEFAULT_CAR_CONTROL_SENSITIVITY, snapshotToCarControls } from './carControls'

function buildSnapshot(overrides: Partial<GamepadSnapshot> = {}): GamepadSnapshot {
  return {
    connected: true,
    id: 'test-pad',
    stick: { x: 0, y: 0 },
    cameraStick: { x: 0, y: 0 },
    buttons: {
      rollLeft: false,
      rollRight: false,
      powerslide: false,
      freeAirRoll: false,
      accelerate: false,
      boost: false,
      reverse: false,
      jump: false,
      reset: false,
      respawn: false,
      rearView: false,
      ballCam: false,
      ballOnRoof: false,
      ballInFront: false,
      ballPass: false,
      ballLaunch: false,
      trainingAssists: false,
    },
    rawButtonsPressed: [],
    ...overrides,
  }
}

describe('snapshotToCarControls', () => {
  it('maps throttle/steer/pitch from stick + accelerate/reverse, negated per the confirmed real-RocketSim sign convention', () => {
    const snapshot = buildSnapshot({
      stick: { x: 0.5, y: 0.25 },
      buttons: {
        ...buildSnapshot().buttons,
        accelerate: true,
      },
    })
    const controls = snapshotToCarControls(snapshot)
    expect(controls.throttle).toBe(1)
    expect(controls.steer).toBeCloseTo(-0.5)
    expect(controls.pitch).toBeCloseTo(-0.25)
  })

  it('discrete rollLeft/rollRight drive roll and leave yaw stick-driven when Free Air Roll is not held', () => {
    const snapshot = buildSnapshot({
      stick: { x: 0.6, y: 0 },
      buttons: {
        ...buildSnapshot().buttons,
        rollRight: true,
      },
    })
    const controls = snapshotToCarControls(snapshot)
    expect(controls.roll).toBe(-1)
    expect(controls.yaw).toBeCloseTo(-0.6)
    expect(controls.handbrake).toBe(false)
  })

  it('Air Roll Left maps to positive RocketSim roll', () => {
    const snapshot = buildSnapshot({
      buttons: { ...buildSnapshot().buttons, rollLeft: true },
    })

    expect(snapshotToCarControls(snapshot).roll).toBe(1)
  })

  it('Air Roll Right maps to negative RocketSim roll', () => {
    const snapshot = buildSnapshot({
      buttons: { ...buildSnapshot().buttons, rollRight: true },
    })

    expect(snapshotToCarControls(snapshot).roll).toBe(-1)
  })

  it('simultaneous Air Roll Left and Right cancel each other', () => {
    const snapshot = buildSnapshot({
      buttons: {
        ...buildSnapshot().buttons,
        rollLeft: true,
        rollRight: true,
      },
    })

    expect(snapshotToCarControls(snapshot).roll).toBe(0)
  })

  it('forward stick + Air Roll Left + jump maps to left diagonal dodge inputs', () => {
    const snapshot = buildSnapshot({
      stick: { x: 0, y: 1 },
      buttons: {
        ...buildSnapshot().buttons,
        rollLeft: true,
        jump: true,
      },
    })

    const controls = snapshotToCarControls(snapshot)

    expect(controls.pitch).toBe(-1)
    expect(controls.yaw).toBeCloseTo(0)
    expect(controls.roll).toBe(1)
    expect(controls.jump).toBe(true)
  })

  it('forward stick + Air Roll Right + jump maps to right diagonal dodge inputs', () => {
    const snapshot = buildSnapshot({
      stick: { x: 0, y: 1 },
      buttons: {
        ...buildSnapshot().buttons,
        rollRight: true,
        jump: true,
      },
    })

    const controls = snapshotToCarControls(snapshot)

    expect(controls.pitch).toBe(-1)
    expect(controls.yaw).toBeCloseTo(0)
    expect(controls.roll).toBe(-1)
    expect(controls.jump).toBe(true)
  })

  it('forward stick + jump without Air Roll maps to straight front dodge inputs', () => {
    const snapshot = buildSnapshot({
      stick: { x: 0, y: 1 },
      buttons: {
        ...buildSnapshot().buttons,
        jump: true,
      },
    })

    const controls = snapshotToCarControls(snapshot)

    expect(controls.pitch).toBe(-1)
    expect(controls.yaw).toBeCloseTo(0)
    expect(controls.roll).toBe(0)
    expect(controls.jump).toBe(true)
  })

  it('Free Air Roll held: redirects steering stick into roll and zeroes yaw, independent of Powerslide', () => {
    const snapshot = buildSnapshot({
      stick: { x: 0.6, y: 0 },
      buttons: {
        ...buildSnapshot().buttons,
        freeAirRoll: true,
      },
    })
    const controls = snapshotToCarControls(snapshot)
    expect(controls.roll).toBeCloseTo(-0.6)
    expect(controls.yaw).toBe(0)
    expect(controls.handbrake).toBe(false)
  })

  it('Powerslide held: sets handbrake only, does not redirect yaw into roll — the two actions are fully independent', () => {
    const snapshot = buildSnapshot({
      stick: { x: 0.6, y: 0 },
      buttons: {
        ...buildSnapshot().buttons,
        powerslide: true,
      },
    })
    const controls = snapshotToCarControls(snapshot)
    expect(controls.handbrake).toBe(true)
    expect(controls.yaw).toBeCloseTo(-0.6) // unaffected — only freeAirRoll redirects yaw
  })

  it('Powerslide and Free Air Roll both held (default bind): handbrake set AND roll redirect active simultaneously', () => {
    const snapshot = buildSnapshot({
      stick: { x: 0.6, y: 0 },
      buttons: {
        ...buildSnapshot().buttons,
        powerslide: true,
        freeAirRoll: true,
      },
    })
    const controls = snapshotToCarControls(snapshot)
    expect(controls.handbrake).toBe(true)
    expect(controls.roll).toBeCloseTo(-0.6)
    expect(controls.yaw).toBe(0)
  })

  it('Free Air Roll held simultaneously with discrete rollLeft/rollRight: Free Air Roll wins (stick-driven roll, not the discrete value)', () => {
    const snapshot = buildSnapshot({
      stick: { x: 1, y: 0 },
      buttons: {
        ...buildSnapshot().buttons,
        freeAirRoll: true,
        rollLeft: true,
      },
    })
    const controls = snapshotToCarControls(snapshot)
    expect(controls.roll).toBeCloseTo(-1)
  })

  it('applies steeringSensitivity only to steer, not pitch/yaw/roll', () => {
    const snapshot = buildSnapshot({ stick: { x: 0.5, y: 0.5 } })
    const controls = snapshotToCarControls(snapshot, {
      ...DEFAULT_CAR_CONTROL_SENSITIVITY,
      steeringSensitivity: 2,
    })
    expect(controls.steer).toBeCloseTo(-1) // clamped from -1 (0.5*2)
    expect(controls.yaw).toBeCloseTo(-0.5) // aerialSensitivity still 1
  })

  it('applies aerialSensitivity to pitch/yaw/roll-while-air-rolling, not steer', () => {
    const snapshot = buildSnapshot({
      stick: { x: 0.4, y: 0.4 },
      buttons: {
        ...buildSnapshot().buttons,
        freeAirRoll: true,
      },
    })
    const controls = snapshotToCarControls(snapshot, {
      ...DEFAULT_CAR_CONTROL_SENSITIVITY,
      aerialSensitivity: 1.5,
    })
    expect(controls.pitch).toBeCloseTo(-0.6)
    expect(controls.roll).toBeCloseTo(-0.6)
    expect(controls.steer).toBeCloseTo(-0.4)
  })

  it.each([false, true])(
    'clamps all analog outputs to [-1, 1] with Free Air Roll=%s',
    (freeAirRoll) => {
      const snapshot = buildSnapshot({
        stick: { x: 1, y: -1 },
        buttons: {
          ...buildSnapshot().buttons,
          freeAirRoll,
        },
      })

      const controls = snapshotToCarControls(snapshot, {
        steeringSensitivity: 2,
        aerialSensitivity: 2,
      })

      for (const value of [controls.steer, controls.pitch, controls.yaw, controls.roll]) {
        expect(value).toBeGreaterThanOrEqual(-1)
        expect(value).toBeLessThanOrEqual(1)
      }
    },
  )

  it('simultaneous accelerate+reverse cancel out to zero throttle (conflicting simultaneous input)', () => {
    const snapshot = buildSnapshot({
      buttons: {
        ...buildSnapshot().buttons,
        accelerate: true,
        reverse: true,
      },
    })
    const controls = snapshotToCarControls(snapshot)
    expect(controls.throttle).toBe(0)
    expect(controls.acceleratePressed).toBe(true)
    expect(controls.reversePressed).toBe(true)
  })

  it('a disconnected/idle snapshot (all zero/false) produces zero controls', () => {
    const rawControls = snapshotToCarControls(buildSnapshot({ connected: false }))
    // `-0` (from negating a zero stick value) and `0` are numerically identical and behave
    // identically everywhere, but `toMatchObject` distinguishes them — same cosmetic class as the
    // already-documented `-0`/`+0` cases in dynamicRotation.test.ts/geometry.test.ts. Normalize here,
    // not in snapshotToCarControls itself (nothing to fix there — negating zero legitimately
    // produces `-0` in JS).
    const controls = Object.fromEntries(
      Object.entries(rawControls).map(([k, v]) => [k, v === 0 ? 0 : v]),
    )
    expect(controls).toMatchObject({
      throttle: 0,
      acceleratePressed: false,
      reversePressed: false,
      steer: 0,
      pitch: 0,
      yaw: 0,
      roll: 0,
      jump: false,
      boost: false,
      handbrake: false,
    })
  })
})

describe('V3.7 analog and selectable response', () => {
  it('uses physical trigger travel even when pressed is false', () => {
    const snapshot = buildSnapshot({ analogThrottle: { accelerate: 0.37, reverse: 0.12 } })
    expect(snapshotToCarControls(snapshot).throttle).toBeCloseTo(0.25)
  })
  it('keeps the original digital mode for A/B', () => {
    const snapshot = buildSnapshot({
      analogThrottle: { accelerate: 0.37, reverse: 0 },
      buttons: {
        ...buildSnapshot().buttons,
        accelerate: true,
      },
    })
    expect(
      snapshotToCarControls(snapshot, { ...DEFAULT_CAR_CONTROL_SENSITIVITY, analogThrottle: false })
        .throttle,
    ).toBe(1)
  })
  it('supports negative throttle, cancellation and keyboard fallback', () => {
    expect(
      snapshotToCarControls(buildSnapshot({ analogThrottle: { accelerate: 0.1, reverse: 0.7 } }))
        .throttle,
    ).toBeCloseTo(-0.6)
    expect(
      snapshotToCarControls(buildSnapshot({ analogThrottle: { accelerate: 0.7, reverse: 0.7 } }))
        .throttle,
    ).toBe(0)
    expect(
      snapshotToCarControls(
        buildSnapshot({
          id: 'keyboard',
          buttons: {
            ...buildSnapshot().buttons,
            reverse: true,
          },
        }),
      ).throttle,
    ).toBe(-1)
  })
  it('applies selected curve before sensitivity without changing yaw or pitch signs', () => {
    const snapshot = buildSnapshot({
      rawStick: { x: 0.575, y: 0.575 },
      stick: { x: 0.575, y: 0.575 },
    })
    const controls = snapshotToCarControls(
      snapshot,
      {
        steeringSensitivity: 1,
        aerialSensitivity: 1.5,
        deadzoneMode: 'axial',
      },
      0.15,
    )
    expect(controls.steer).toBeCloseTo(-0.5)
    expect(controls.pitch).toBeCloseTo(-0.75)
    expect(controls.yaw).toBeCloseTo(-0.75)
  })
  it('does not rescale keyboard or snapshots without raw axes', () => {
    const snapshot = buildSnapshot({ id: 'keyboard', stick: { x: 0.7071, y: 0.7071 } })
    expect(
      snapshotToCarControls(snapshot, {
        ...DEFAULT_CAR_CONTROL_SENSITIVITY,
        deadzoneMode: 'radial',
      }).yaw,
    ).toBeCloseTo(-0.7071)
  })
})
