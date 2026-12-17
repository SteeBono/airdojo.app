/** A presentation-only controller. It never advances or throttles the simulation. */
export const MIN_ADAPTIVE_DPR = 0.5
const WINDOW_SECONDS = 1
const LOWER_RATIO = 0.9
const UPPER_RATIO = 0.97
const DOWN_WINDOWS = 2
const UP_WINDOWS = 6
const STEP = 0.125

export class AdaptiveResolutionController {
  private elapsed = 0
  private frames = 0
  private slowWindows = 0
  private fastWindows = 0
  private currentDpr: number
  private readonly ceiling: number
  private readonly target: number

  constructor(ceiling: number, target: number) {
    this.ceiling = ceiling
    this.target = target
    this.currentDpr = ceiling
  }

  get dpr(): number {
    return this.currentDpr
  }

  /** Keep the chosen resolution when paused, but discard old performance samples. */
  resetSamples(): void {
    this.elapsed = 0
    this.frames = 0
    this.slowWindows = 0
    this.fastWindows = 0
  }

  /** Returns a new DPR only when a sustained performance window warrants a change. */
  sample(seconds: number): number | undefined {
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 1) {
      this.resetSamples()
      return undefined
    }
    this.elapsed += seconds
    this.frames++
    if (this.elapsed + 1e-9 < WINDOW_SECONDS) return undefined
    const fps = this.frames / this.elapsed
    this.elapsed = 0
    this.frames = 0
    this.slowWindows = fps < this.target * LOWER_RATIO ? this.slowWindows + 1 : 0
    this.fastWindows = fps >= this.target * UPPER_RATIO ? this.fastWindows + 1 : 0
    const floor = Math.min(this.ceiling, MIN_ADAPTIVE_DPR)
    let next = this.currentDpr
    if (this.slowWindows >= DOWN_WINDOWS) next = Math.max(floor, next - STEP)
    else if (this.fastWindows >= UP_WINDOWS) next = Math.min(this.ceiling, next + STEP)
    if (next === this.currentDpr) return undefined
    this.currentDpr = next
    this.resetSamples()
    return next
  }
}
