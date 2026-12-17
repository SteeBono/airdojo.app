/** Schedules presentation only; never schedules or advances the simulation. */
export class RenderFramePacer {
  private elapsed = 0
  private previousLimit: number | null = null

  reset(): void {
    this.elapsed = 0
    this.previousLimit = null
  }

  shouldRender(deltaSeconds: number, limit: number): boolean {
    if (this.previousLimit !== limit) {
      this.previousLimit = limit
      this.elapsed = 0
      return true
    }
    if (limit === 0) return true
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      this.reset()
      return true
    }
    const interval = 1 / limit
    this.elapsed += deltaSeconds
    // Keep fractional time to avoid rounding down to a divisor of the display refresh rate.
    // Never draw multiple frames to catch up after a stall.
    if (this.elapsed + 1e-9 < interval) return false
    this.elapsed = Math.max(
      0,
      this.elapsed - Math.floor((this.elapsed + 1e-9) / interval) * interval,
    )
    return true
  }
}

interface PresentationFrame {
  scheduled: boolean
  presentedAt: number | null
  serial: number
}

const frames = new WeakMap<object, PresentationFrame>()

export function beginPresentation(renderer: object, scheduled: boolean): void {
  const frame = frames.get(renderer) ?? { scheduled, presentedAt: null, serial: 0 }
  frame.scheduled = scheduled
  frames.set(renderer, frame)
}

export function isPresentationScheduled(renderer: object): boolean {
  return frames.get(renderer)?.scheduled ?? true
}

export function recordPresentation(renderer: object, timeMs: number): void {
  const frame = frames.get(renderer) ?? { scheduled: true, presentedAt: null, serial: 0 }
  frame.presentedAt = timeMs
  frame.serial++
  frames.set(renderer, frame)
}

export function getPresentation(renderer: object): Readonly<PresentationFrame> | undefined {
  return frames.get(renderer)
}
