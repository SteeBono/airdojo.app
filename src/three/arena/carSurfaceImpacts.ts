import type { NativeCarSurfaceImpact } from '../../physics/carSurfaceImpactTelemetry'
export const CAR_SURFACE_FX = {
  minApproachUU: 120,
  minDeltaUU: 55,
  cooldownTicks: 9,
  mergeDistanceUU: 200,
  capacity: 12,
  lifetime: 0.22,
  startRadiusUU: 18,
  endRadiusUU: 82,
  opacity: 0.65,
} as const
const dot = (a: readonly number[], b: readonly number[]) =>
  a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!
const distance = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)
export const isFlatFloorImpact = (c: NativeCarSurfaceImpact) => c.normal[2] > 0.94 && c.point[2] < 5
export class CarSurfaceImpactTracker {
  private readonly includeFloor: boolean

  constructor(includeFloor = false) {
    this.includeFloor = includeFloor
  }
  private tick = 0
  private recent: Array<NativeCarSurfaceImpact & { tick: number }> = []
  private queue: NativeCarSurfaceImpact[] = []
  reset() {
    this.tick = 0
    this.recent = []
    this.queue = []
  }
  sample(contacts: readonly NativeCarSurfaceImpact[]) {
    this.tick++
    this.recent = this.recent.filter((e) => this.tick - e.tick < CAR_SURFACE_FX.cooldownTicks)
    const strong = contacts
      .filter(
        (c) =>
          (this.includeFloor || !isFlatFloorImpact(c)) &&
          c.approachSpeedUU >= CAR_SURFACE_FX.minApproachUU &&
          (c.normalDeltaSpeedUU >= CAR_SURFACE_FX.minDeltaUU || c.normalImpulseBT > 0),
      )
      .sort(
        (a, b) =>
          Math.max(b.approachSpeedUU, b.normalDeltaSpeedUU) -
          Math.max(a.approachSpeedUU, a.normalDeltaSpeedUU),
      )
    for (const c of strong) {
      if (
        this.recent.some(
          (e) =>
            e.nativeCarId === c.nativeCarId &&
            dot(e.normal, c.normal) > 0.8 &&
            distance(e.point, c.point) < CAR_SURFACE_FX.mergeDistanceUU,
        )
      )
        continue
      this.recent.push({ ...c, tick: this.tick })
      if (this.queue.length === CAR_SURFACE_FX.capacity) this.queue.shift()
      this.queue.push(c)
    }
  }
  drain() {
    return this.queue.splice(0)
  }
}
