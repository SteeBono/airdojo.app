/** Pure 120 Hz gameplay evaluator. The physics engine remains authoritative. */
export const HALF_FLIP_TICK_RATE = 120
export const HALF_FLIP_TIMEOUT_TICKS = 3 * HALF_FLIP_TICK_RATE
const LANDING_TICKS = 6
const ANGLE_TOLERANCE = 25

export type HalfFlipPhase = 'ready' | 'jump' | 'backflip' | 'cancel' | 'recovery' | 'complete'
export interface HalfFlipSample {
  forward: readonly [number, number, number]
  upY: number
  grounded: boolean
  wheels: number
  hasJumped: boolean
  isFlipping: boolean
  pitch: number
  roll: number
}
export interface HalfFlipOutcome {
  success: boolean
  reason: 'success' | 'no-backflip' | 'no-cancel' | 'wrong-heading' | 'not-upright' | 'timeout'
  elapsedMs: number
  cancelMs: number | null
  headingErrorDeg: number | null
  uprightErrorDeg: number
}
const angle = (cos: number) => (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI
const horizontal = (v: HalfFlipSample['forward']): [number, number] | null => {
  const length = Math.hypot(v[0], v[2])
  return length > 0.001 ? [v[0] / length, v[2] / length] : null
}

export class HalfFlipTracker {
  phase: HalfFlipPhase = 'ready'
  outcome: HalfFlipOutcome | null = null
  private heading: [number, number] | null = null
  private ticks = 0
  private dodgeTick: number | null = null
  private cancelTick: number | null = null
  private landingTicks = 0
  private wasFlipping = false

  advance(s: HalfFlipSample): HalfFlipOutcome | null {
    if (this.outcome) return this.outcome
    if (this.phase === 'ready') {
      if (s.grounded) {
        this.heading = horizontal(s.forward) ?? this.heading
        return null
      }
      if (!s.hasJumped || !this.heading) return null
      this.phase = 'jump'
    }
    this.ticks++
    // Recognize a real backward dodge, not merely a second jump or stick input.
    if (this.dodgeTick === null && s.isFlipping && !this.wasFlipping && s.pitch >= 0.5) {
      this.dodgeTick = this.ticks
      this.phase = 'backflip'
    }
    this.wasFlipping = s.isFlipping
    // This is a cancel INPUT observation, not proof that RocketSim's flip was cancelled.
    if (this.dodgeTick !== null && this.cancelTick === null && s.isFlipping && s.pitch <= -0.5) {
      this.cancelTick = this.ticks
      this.phase = 'cancel'
    }
    if (this.cancelTick !== null && (Math.abs(s.roll) >= 0.5 || !s.isFlipping)) {
      this.phase = 'recovery'
    }
    this.landingTicks = s.grounded && s.wheels >= 3 && !s.isFlipping ? this.landingTicks + 1 : 0
    const heading = horizontal(s.forward)
    const headingErrorDeg =
      heading && this.heading
        ? angle(-heading[0] * this.heading[0] - heading[1] * this.heading[1])
        : null
    const uprightErrorDeg = angle(s.upY)
    if (this.landingTicks >= LANDING_TICKS) {
      const reason =
        this.dodgeTick === null
          ? 'no-backflip'
          : this.cancelTick === null
            ? 'no-cancel'
            : uprightErrorDeg > ANGLE_TOLERANCE
              ? 'not-upright'
              : headingErrorDeg === null || headingErrorDeg > ANGLE_TOLERANCE
                ? 'wrong-heading'
                : 'success'
      this.finish(reason, headingErrorDeg, uprightErrorDeg)
    } else if (this.ticks >= HALF_FLIP_TIMEOUT_TICKS) {
      this.finish('timeout', headingErrorDeg, uprightErrorDeg)
    }
    return this.outcome
  }

  private finish(
    reason: HalfFlipOutcome['reason'],
    headingErrorDeg: number | null,
    uprightErrorDeg: number,
  ) {
    this.phase = 'complete'
    this.outcome = {
      success: reason === 'success',
      reason,
      elapsedMs: (this.ticks * 1000) / HALF_FLIP_TICK_RATE,
      cancelMs:
        this.dodgeTick !== null && this.cancelTick !== null
          ? ((this.cancelTick - this.dodgeTick) * 1000) / HALF_FLIP_TICK_RATE
          : null,
      headingErrorDeg,
      uprightErrorDeg,
    }
  }
}
