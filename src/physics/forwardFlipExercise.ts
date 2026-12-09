/** Gameplay grading at 120 Hz, independent of rendering and engine implementation. */
export type ForwardFlipKind = 'speed-flip' | 'diagonal-flip'
export type ForwardFlipPhase = 'ready' | 'jump' | 'dodge' | 'cancel' | 'landing' | 'complete'
export interface ForwardFlipSample {
  forward: readonly [number, number, number]
  velocity: readonly [number, number, number] // scene units/s
  upY: number
  grounded: boolean
  wheels: number
  hasJumped: boolean
  isFlipping: boolean
  pitch: number
  yaw: number
  roll: number
  boost: boolean
}
export interface ForwardFlipOutcome {
  success: boolean
  reason:
    | 'success'
    | 'no-diagonal'
    | 'no-early-cancel'
    | 'no-boost'
    | 'not-upright'
    | 'wrong-heading'
    | 'timeout'
  elapsedMs: number
  cancelMs: number | null
  dodgeAngleDeg: number | null
  headingErrorDeg: number | null
  peakSpeedScene: number
}
const RATE = 120
const CANCEL_WINDOW_TICKS = 12 // provisional coaching threshold: 100 ms
const horizontal = (v: readonly [number, number, number]): [number, number] | null => {
  const n = Math.hypot(v[0], v[2])
  return n > 1e-6 ? [v[0] / n, v[2] / n] : null
}
const angle = (cos: number) => (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI

export class ForwardFlipTracker {
  phase: ForwardFlipPhase = 'ready'
  outcome: ForwardFlipOutcome | null = null
  private heading: [number, number] | null = null
  private prev: ForwardFlipSample | null = null
  private ticks = 0
  private dodgeTick: number | null = null
  private cancelTick: number | null = null
  private dodgeAngle: number | null = null
  private boosted = false
  private landingTicks = 0
  private peak = 0
  private readonly kind: ForwardFlipKind
  constructor(kind: ForwardFlipKind) {
    this.kind = kind
  }

  advance(s: ForwardFlipSample): ForwardFlipOutcome | null {
    if (this.outcome) return this.outcome
    const prev = this.prev
    this.prev = s
    if (this.phase === 'ready') {
      if (s.grounded) {
        this.heading = horizontal(s.forward) ?? this.heading
        return null
      }
      if (!s.hasJumped || !this.heading) return null
      this.phase = 'jump'
    }
    this.ticks++
    this.peak = Math.max(this.peak, Math.hypot(s.velocity[0], s.velocity[2]))
    if (this.dodgeTick === null && s.isFlipping && !prev?.isFlipping) {
      this.dodgeTick = this.ticks
      this.phase = 'dodge'
      // Actual horizontal impulse relative to the pre-dodge car heading, not stick angle.
      const forward = prev && horizontal(prev.forward)
      const delta =
        prev && horizontal([s.velocity[0] - prev.velocity[0], 0, s.velocity[2] - prev.velocity[2]])
      if (forward && delta) this.dodgeAngle = angle(forward[0] * delta[0] + forward[1] * delta[1])
    }
    if (this.dodgeTick !== null) {
      if (s.isFlipping && s.boost) this.boosted = true
      if (this.cancelTick === null && s.isFlipping && s.pitch >= 0.5) {
        this.cancelTick = this.ticks
        this.phase = 'cancel'
      }
      if (!s.isFlipping) this.phase = 'landing'
    }
    this.landingTicks = s.grounded && s.wheels >= 3 && !s.isFlipping ? this.landingTicks + 1 : 0
    const heading = horizontal(s.forward)
    const headingError =
      heading && this.heading
        ? angle(heading[0] * this.heading[0] + heading[1] * this.heading[1])
        : null
    if (this.landingTicks < 6 && this.ticks < 360) return null
    const speed = this.kind === 'speed-flip'
    const diagonal =
      this.dodgeAngle !== null &&
      this.dodgeAngle >= (speed ? 10 : 20) &&
      this.dodgeAngle <= (speed ? 65 : 70)
    const reason: ForwardFlipOutcome['reason'] =
      this.landingTicks < 6
        ? 'timeout'
        : !diagonal
          ? 'no-diagonal'
          : speed &&
              (this.cancelTick === null ||
                this.dodgeTick === null ||
                this.cancelTick - this.dodgeTick > CANCEL_WINDOW_TICKS)
            ? 'no-early-cancel'
            : speed && !this.boosted
              ? 'no-boost'
              : angle(s.upY) > 25
                ? 'not-upright'
                : speed && (headingError === null || headingError > 35)
                  ? 'wrong-heading'
                  : 'success'
    this.phase = 'complete'
    this.outcome = {
      success: reason === 'success',
      reason,
      elapsedMs: (this.ticks * 1000) / RATE,
      cancelMs:
        this.cancelTick !== null && this.dodgeTick !== null
          ? ((this.cancelTick - this.dodgeTick) * 1000) / RATE
          : null,
      dodgeAngleDeg: this.dodgeAngle,
      headingErrorDeg: headingError,
      peakSpeedScene: this.peak,
    }
    return this.outcome
  }
}
