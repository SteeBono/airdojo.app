import { UU_TO_SCENE as unit } from './coordinates'
import type { BallTelemetry } from './engine'
import { goalCrossing } from './shotPrediction'

export type DrillResult = 'Goal' | 'Save' | 'Conceded' | 'Time up' | 'No touch'
export function completed(result: DrillResult | null) {
  return result === 'Goal' || result === 'Save'
}

// Only physics ticks count. A pause, the initial hold and replay never consume the clock.
export class DrillAttempt {
  private readonly defence: boolean
  private readonly hz: number
  private previous: BallTelemetry['position']
  private touchedAt: number | null = null
  private ticks = 0
  result: DrillResult | null = null

  constructor(defence: boolean, start: BallTelemetry['position'], hz: number) {
    this.defence = defence
    this.previous = start
    this.hz = hz
  }
  contact() {
    this.touchedAt = this.ticks
  }
  tick(ball: BallTelemetry, radius: number, seconds: number) {
    if (this.result) return
    this.ticks++
    const [x, z, y] = ball.position
    const p = this.previous
    this.previous = ball.position
    const crossing = goalCrossing(
      p[0] / unit,
      -p[2] / unit,
      p[1] / unit,
      x / unit,
      -y / unit,
      z / unit,
      radius / unit,
      this.ticks,
      this.hz,
    )
    const touched = this.touchedAt !== null
    if (crossing) {
      this.result =
        crossing.outcome === 'Own Goal'
          ? 'Conceded'
          : !touched
            ? 'No touch'
            : this.defence
              ? 'Save'
              : 'Goal'
    } else if (this.defence && this.touchedAt !== null && this.ticks - this.touchedAt >= this.hz) {
      // Give a deflection time to enter the net. A clear must move away
      // from blue or cross wide of the posts without curving back in.
      const [vx, , vy] = ball.linearVelocity
      const cleared = y < 4050 * unit && vy < -100 * unit
      const wide = Math.abs(x) > 1400 * unit && vx * x >= 0
      if (cleared || wide) this.result = 'Save'
    }
    if (!this.result && this.ticks >= seconds * this.hz) {
      // A stopped ball outside the goal also counts. Never credit an untouched shot.
      const safe =
        Math.abs(x) > 1250 * unit || (y < 4970 * unit && ball.linearVelocity[2] < 80 * unit)
      this.result = this.defence && touched && safe ? 'Save' : 'Time up'
    }
    return this.result
  }
  remaining(seconds: number) {
    return Math.max(0, Math.ceil(seconds - this.ticks / this.hz))
  }
}
