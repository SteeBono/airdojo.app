import type { CarControlsInput } from '@/physics/engine'

/**
 * One per arena. The vehicle and coupled callbacks run before the cheaper ball pass.
 * Each predictor owns its last successful sample, so remounts cannot leave stale jobs.
 */
export class PredictionSchedule {
  private occupiedAt = -Infinity

  claim(
    kind: 'car' | 'ball',
    now: number,
    deltaSeconds: number,
    last: number,
    interval: number,
    reset: boolean,
  ) {
    if (!reset && now >= last && Number.isFinite(last)) {
      const overdue = now - last - interval
      if (overdue < -1e-6) return false
      // Defer only on the first frame where a refresh is due. At lower FPS allow
      // the cheaper ball pass to share a frame, then favour freshness for all.
      const canWait = deltaSeconds <= (kind === 'ball' ? 1 / 40 : 1 / 25)
      if (now === this.occupiedAt && canWait && overdue + 1e-6 < deltaSeconds * 1000) return false
    }
    this.occupiedAt = now
    return true
  }
}

/** Only inputs forwarded to RocketSim affect the two forecasts. */
export function hasNeutralControls(input: CarControlsInput) {
  return (
    input.throttle === 0 &&
    input.steer === 0 &&
    input.pitch === 0 &&
    input.yaw === 0 &&
    input.roll === 0 &&
    !input.jump &&
    !input.boost &&
    !input.handbrake
  )
}
