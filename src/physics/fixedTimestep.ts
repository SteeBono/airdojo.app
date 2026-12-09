export const DEFAULT_TICK_RATE = 120
export const MAX_TICKS_PER_FRAME = 10
export const MAX_DELTA_SEC = 0.05

export interface FixedTimestepOptions {
  tickRate?: number
  maxTicksPerFrame?: number
  maxDeltaSec?: number
}

export class FixedTimestep {
  private accumulatorSec = 0
  private lastClockMs: number | null = null

  private readonly tickTimeSec: number
  private readonly maxTicksPerFrame: number
  private readonly maxDeltaSec: number

  constructor(options: FixedTimestepOptions = {}) {
    const tickRate = options.tickRate ?? DEFAULT_TICK_RATE

    if (!Number.isFinite(tickRate) || tickRate <= 0) {
      throw new Error('Invalid physics tick rate')
    }

    this.tickTimeSec = 1 / tickRate
    this.maxTicksPerFrame = options.maxTicksPerFrame ?? MAX_TICKS_PER_FRAME
    this.maxDeltaSec = options.maxDeltaSec ?? MAX_DELTA_SEC
  }

  advance(clockElapsedMs: number, running: boolean, step: () => void, simulationSpeed = 1): number {
    if (!Number.isFinite(clockElapsedMs)) {
      this.reset()
      return 0
    }

    const previousClockMs = this.lastClockMs
    this.lastClockMs = clockElapsedMs

    if (!running || previousClockMs === null) {
      this.accumulatorSec = 0
      return 0
    }

    if (clockElapsedMs < previousClockMs) {
      this.accumulatorSec = 0
      return 0
    }

    if (!Number.isFinite(simulationSpeed) || simulationSpeed <= 0) {
      this.accumulatorSec = 0
      return 0
    }

    const deltaSec =
      Math.min(this.maxDeltaSec, (clockElapsedMs - previousClockMs) / 1000) * simulationSpeed

    this.accumulatorSec = Math.min(
      this.accumulatorSec + deltaSec,
      this.tickTimeSec * this.maxTicksPerFrame,
    )

    let ticks = 0

    while (this.accumulatorSec + 1e-9 >= this.tickTimeSec && ticks < this.maxTicksPerFrame) {
      step()

      this.accumulatorSec = Math.max(0, this.accumulatorSec - this.tickTimeSec)

      ticks++
    }

    return ticks
  }

  singleStep(clockElapsedMs: number, step: () => void): void {
    this.reset(clockElapsedMs)
    step()
  }

  getAccumulatorSeconds(): number {
    return this.accumulatorSec
  }

  getInterpolationAlpha(): number {
    return this.accumulatorSec / this.tickTimeSec
  }

  reset(clockElapsedMs: number | null = null): void {
    this.accumulatorSec = 0
    this.lastClockMs = clockElapsedMs
  }
}
