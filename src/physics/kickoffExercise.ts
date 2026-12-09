/** Timing in simulation ticks; no wall-clock or render-frame dependence. */
export const KICKOFF_TICK_RATE = 120
export const KICKOFF_DISTANCE_UU = 3500
export const KICKOFF_START_BOOST = 33.3333
export const KICKOFF_REFERENCE_SEC = [1.85, 2.0] as const
const TIMEOUT_TICKS = 5 * KICKOFF_TICK_RATE
export interface KickoffSample {
  carPosition: readonly [number, number, number] // UU
  carVelocity: readonly [number, number, number] // UU/s
  ballPosition: readonly [number, number, number] // UU
  ballVelocity: readonly [number, number, number] // UU/s
  ballRadius: number // UU
  throttle: number
  boostPressed: boolean
  jump: boolean
  boostRemaining: number
}
export interface KickoffOutcome {
  reason: 'touch-estimated' | 'timeout'
  elapsedSec: number
  contactSpeedUU: number
  ballSpeedUU: number
  boostRemaining: number
}
export class KickoffTracker {
  elapsedTicks = 0
  outcome: KickoffOutcome | null = null
  private previousBallVelocity: KickoffSample['ballVelocity'] | null = null
  advance(s: KickoffSample): KickoffOutcome | null {
    if (this.outcome) return this.outcome
    const previous = this.previousBallVelocity
    this.previousBallVelocity = s.ballVelocity
    const carSpeed = Math.hypot(...s.carVelocity)
    // Do not start on an input that was suppressed by the respawn/settling path.
    if (
      !this.elapsedTicks &&
      (!(Math.abs(s.throttle) > 0.05 || s.boostPressed || s.jump) || carSpeed < 1)
    )
      return null
    this.elapsedTicks++
    const near =
      Math.hypot(
        s.carPosition[0] - s.ballPosition[0],
        s.carPosition[1] - s.ballPosition[1],
        s.carPosition[2] - s.ballPosition[2],
      ) <=
      s.ballRadius + 150
    // No collision event in the current bridge. Horizontal impulse + proximity filters out gravity
    // and ordinary floor bounces. Purely vertical touches may be missed; never label as exact contact.
    const impulse = previous
      ? Math.hypot(s.ballVelocity[0] - previous[0], s.ballVelocity[2] - previous[2])
      : 0
    const touched = near && impulse >= 30 && Math.hypot(s.ballVelocity[0], s.ballVelocity[2]) >= 30
    if (!touched && this.elapsedTicks < TIMEOUT_TICKS) return null
    this.outcome = {
      reason: touched ? 'touch-estimated' : 'timeout',
      elapsedSec: this.elapsedTicks / KICKOFF_TICK_RATE,
      contactSpeedUU: carSpeed,
      ballSpeedUU: Math.hypot(...s.ballVelocity),
      boostRemaining: s.boostRemaining,
    }
    return this.outcome
  }
}
