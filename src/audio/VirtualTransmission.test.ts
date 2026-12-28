import { describe, expect, it } from 'vitest'
import { sedanProfile } from './EngineAudioProfiles'
import { TRANSMISSION_SETTINGS } from './TransmissionSettings'
import { VirtualTransmission, type EngineInput } from './VirtualTransmission'

function input(overrides: Partial<EngineInput> = {}): EngineInput {
  return {
    isOnGround: true,
    isFlipping: false,
    hasJumped: false,
    hasDoubleJumped: false,
    hasFlipped: false,
    speedKmh: 0,
    throttle: 0,
    isBoosting: false,
    ...overrides,
  }
}

const DT = 1 / 60

describe('VirtualTransmission', () => {
  it('starts at the profile idle RPM and stays there at rest', () => {
    const t = new VirtualTransmission(sedanProfile)
    const state = t.update(input({ isOnGround: true, throttle: 0, speedKmh: 0 }), DT)
    expect(state.rpm).toBeCloseTo(sedanProfile.idleRPM, 0)
    expect(state.gear).toBe(1) // displayGear = gear(0) + 1 + virtualGear(0)
  })

  it('reset() returns the simulation to the idle baseline', () => {
    const t = new VirtualTransmission(sedanProfile)
    // Drive it away from idle first.
    for (let i = 0; i < 120; i++) {
      t.update(input({ isOnGround: true, throttle: 1, speedKmh: 40 }), DT)
    }
    t.reset()
    const state = t.update(input({ isOnGround: true, throttle: 0, speedKmh: 0 }), DT)
    expect(state.rpm).toBeCloseTo(sedanProfile.idleRPM, 0)
    expect(state.gear).toBe(1)
  })

  it('clamps RPM output within [idleRPM, maxRPM] under sustained full-throttle acceleration and shifts at least once', () => {
    const t = new VirtualTransmission(sedanProfile)
    const topFirstGear = TRANSMISSION_SETTINGS.gearTopSpeedsKmh[0]!
    const topLastGear = TRANSMISSION_SETTINGS.gearTopSpeedsKmh.at(-1)!
    const durationSeconds = 6
    const ticks = Math.round(durationSeconds / DT)

    let shiftedAtLeastOnce = false
    let finalState = t.update(input({ isOnGround: true, throttle: 1, speedKmh: 0 }), DT)

    for (let i = 1; i < ticks; i++) {
      // Linearly ramp speed from 0 well past the top gear's threshold, as a real accelerating car would.
      const speedKmh = Math.min(topLastGear + 10, (topFirstGear + 20) * (i / ticks) * 3)
      finalState = t.update(input({ isOnGround: true, throttle: 1, speedKmh }), DT)
      expect(finalState.rpm).toBeGreaterThanOrEqual(sedanProfile.idleRPM - 1)
      expect(finalState.rpm).toBeLessThanOrEqual(sedanProfile.maxRPM + 1)
      if (finalState.shifted) shiftedAtLeastOnce = true
    }

    expect(shiftedAtLeastOnce).toBe(true)
    expect(finalState.gear).toBeGreaterThan(1)
  })

  it('drops RPM on the first timed upshift and stays in second at steady speed', () => {
    const t = new VirtualTransmission(sedanProfile)
    const drive = input({ speedKmh: TRANSMISSION_SETTINGS.gearTopSpeedsKmh[0]! + 1, throttle: 1 })
    const dt = 1 / 120
    let state = t.update(drive, dt)
    const maxTicks = Math.ceil((TRANSMISSION_SETTINGS.gearShiftIntervalsSeconds[0]! + 0.5) / dt)
    let before = state
    for (let i = 1; i < maxTicks && !state.shifted; i++) {
      before = state
      state = t.update(drive, dt)
    }
    expect(before.gear).toBe(1)
    expect(state.shifted).toBe(true)
    expect(state.gear).toBe(2)
    const shift = TRANSMISSION_SETTINGS.gearShift
    const ticks = Math.ceil((shift.throttleCutMs + shift.rpmDropMs) / (1000 * dt))
    for (let i = 0; i < ticks; i++) state = t.update(drive, dt)
    expect(state.rpm).toBeLessThan(before.rpm)
    expect(state.gear).toBe(2)
  })

  it('climbs RPM toward maxRPM while airborne and clamps at maxRPM', () => {
    const t = new VirtualTransmission(sedanProfile)
    // Never grounded in this instance's history, so the jump-protection branch never engages —
    // isolates the plain airborne-climb path (`settings.airborne.riseRPMPerSecond`).
    const remainingRpm = sedanProfile.maxRPM - sedanProfile.idleRPM
    const secondsToMax = remainingRpm / TRANSMISSION_SETTINGS.airborne.riseRPMPerSecond
    const ticks = Math.ceil(secondsToMax / DT) + 10

    let last = t.update(
      input({
        isOnGround: false,
        throttle: 0.5,
        speedKmh: 20,
      }),
      DT,
    )
    for (let i = 1; i < ticks; i++) {
      const next = t.update(
        input({
          isOnGround: false,
          throttle: 0.5,
          speedKmh: 20,
        }),
        DT,
      )
      expect(next.rpm).toBeGreaterThanOrEqual(last.rpm - 1e-6)
      last = next
    }
    expect(last.rpm).toBeCloseTo(sedanProfile.maxRPM, 0)
  })

  it('does not change gear during a quick, grace-covered hop (protected jump)', () => {
    const t = new VirtualTransmission(sedanProfile)
    const grounded = t.update(
      input({
        isOnGround: true,
        throttle: 0.5,
        speedKmh: 10,
      }),
      DT,
    )
    expect(grounded.gear).toBe(1)

    // A jump well within `dodge.jumpGraceMs` (250ms) — the comment in VirtualTransmission.update()
    // documents this should "freeze gear/shift clocks until touchdown; do not enter aerial mode."
    const hop = t.update(
      input({
        isOnGround: false,
        hasJumped: true,
        throttle: 0.5,
        speedKmh: 10,
      }),
      DT,
    )
    expect(hop.gear).toBe(grounded.gear)

    const landed = t.update(
      input({
        isOnGround: true,
        throttle: 0.5,
        speedKmh: 10,
      }),
      DT,
    )
    expect(landed.gear).toBe(grounded.gear)
  })

  it('re-engages a gear appropriate to ground speed after a real (non-protected) landing', () => {
    const t = new VirtualTransmission(sedanProfile)
    // Establish grounded history, then go genuinely airborne for long enough to exceed
    // dodge.maxProtectedAirMs, so the landing is treated as a real airborne period.
    t.update(input({ isOnGround: true, throttle: 1, speedKmh: 5 }), DT)
    const airborneTicks = Math.ceil(TRANSMISSION_SETTINGS.dodge.maxProtectedAirMs / 1000 / DT) + 5
    for (let i = 0; i < airborneTicks; i++) {
      t.update(input({ isOnGround: false, throttle: 1, speedKmh: 5 }), DT)
    }
    // Land at a speed within the 3rd gear's band.
    const landingSpeed =
      (TRANSMISSION_SETTINGS.gearTopSpeedsKmh[1]! + TRANSMISSION_SETTINGS.gearTopSpeedsKmh[2]!) / 2
    let landed = t.update(
      input({
        isOnGround: true,
        throttle: 1,
        speedKmh: landingSpeed,
      }),
      DT,
    )
    // The re-gear logic only fires once `landing.shiftDelayMs` has elapsed since touchdown — keep
    // ticking at the same landing speed until that delay has passed.
    const landingDelayTicks = Math.ceil(TRANSMISSION_SETTINGS.landing.shiftDelayMs / 1000 / DT) + 2
    for (let i = 0; i < landingDelayTicks; i++) {
      landed = t.update(
        input({
          isOnGround: true,
          throttle: 1,
          speedKmh: landingSpeed,
        }),
        DT,
      )
    }
    // displayGear = gear + 1, so landing partway into gear index 2 should read as gear 3.
    expect(landed.gear).toBe(3)
  })
})
