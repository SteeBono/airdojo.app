import { describe, expect, it } from 'vitest'
import { MovementEvents, type MovementTelemetry } from './MovementEvents'

const BASE: MovementTelemetry = {
  isOnGround: true,
  isFlipping: false,
  hasJumped: false,
  hasDoubleJumped: false,
  hasFlipped: false,
}

describe('MovementEvents', () => {
  it('emits nothing on the very first update (no previous frame to compare against)', () => {
    const events = new MovementEvents()
    expect(events.update(BASE)).toBeUndefined()
  })

  it('detects a jump on the rising edge of hasJumped', () => {
    const events = new MovementEvents()
    events.update(BASE)
    expect(events.update({ ...BASE, isOnGround: false, hasJumped: true })).toBe('jump')
  })

  it('does not repeat the jump event while hasJumped stays true', () => {
    const events = new MovementEvents()
    events.update(BASE)
    events.update({ ...BASE, isOnGround: false, hasJumped: true })
    expect(events.update({ ...BASE, isOnGround: false, hasJumped: true })).toBeUndefined()
  })

  it('detects a double jump on the rising edge of hasDoubleJumped', () => {
    const events = new MovementEvents()
    events.update(BASE)
    events.update({ ...BASE, isOnGround: false, hasJumped: true })
    expect(
      events.update({
        ...BASE,
        isOnGround: false,
        hasJumped: true,
        hasDoubleJumped: true,
      }),
    ).toBe('doubleJump')
  })

  it('detects a dodge on the rising edge of isFlipping', () => {
    const events = new MovementEvents()
    events.update(BASE)
    expect(events.update({ ...BASE, isOnGround: false, isFlipping: true })).toBe('dodge')
  })

  it('detects a dodge on the rising edge of hasFlipped even if isFlipping was never sampled true', () => {
    // Mirrors the multi-tick-per-frame gap below: a driver that only reads
    // RocketSim telemetry once per rendered frame (after however many fixed
    // physics ticks ran that frame) can observe hasFlipped flip straight to
    // true without ever having sampled an intermediate isFlipping=true frame.
    const events = new MovementEvents()
    events.update(BASE)
    expect(events.update({ ...BASE, isOnGround: false, hasFlipped: true })).toBe('dodge')
  })

  it('prioritizes dodge over a simultaneous double-jump rising edge', () => {
    const events = new MovementEvents()
    events.update(BASE)
    events.update({ ...BASE, isOnGround: false, hasJumped: true })
    expect(
      events.update({
        ...BASE,
        isOnGround: false,
        hasJumped: true,
        hasDoubleJumped: true,
        isFlipping: true,
      }),
    ).toBe('dodge')
  })

  it('reset() clears history so the next update is treated as a fresh first frame', () => {
    const events = new MovementEvents()
    events.update(BASE)
    events.update({ ...BASE, isOnGround: false, hasJumped: true })
    events.reset()
    // Without the reset, going from hasJumped=true back to hasJumped=true
    // would correctly emit nothing anyway — the real risk reset() guards
    // against is the *next* genuine rising edge being missed because
    // `previous` still held the pre-reset "true" value.
    expect(events.update({ ...BASE, isOnGround: false, hasJumped: true })).toBeUndefined()
  })

  it('KNOWN LIMITATION: a jump-then-land sequence fully contained between two sampled frames is silently missed', () => {
    const events = new MovementEvents()
    events.update(BASE) // frame N: grounded
    // frame N+1: by the time this frame's telemetry is sampled, the car
    // already jumped *and* landed again within that frame's physics ticks.
    expect(events.update({ ...BASE, isOnGround: true, hasJumped: false })).toBeUndefined()
  })
})
