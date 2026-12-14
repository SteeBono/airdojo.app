import { VEHICLE_FX as FX } from './vehicleFxState'

type Vec = readonly [number, number, number]
export type TrailPair = readonly [Vec, Vec]
interface Sample {
  time: number
  pair: TrailPair
}
export interface TrailPoint {
  pair: TrailPair
  age: number
}
const mix = (a: Vec, b: Vec, t: number): Vec => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const distance = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
export const MAX_TRAIL_POINTS = Math.ceil(FX.trailLifetime / FX.trailSampleInterval) + 3

/** World-space wheel-side history. Never join separate supersonic bursts. */
export class SupersonicTrail {
  private time = 0
  private nextTime = 0
  private samples: Sample[] = []
  private previous: TrailPair | null = null
  private epoch: number | undefined
  reset() {
    this.samples = []
    this.previous = null
    this.nextTime = this.time
  }
  advance(dt: number, pair: TrailPair | null, active: boolean, epoch: number) {
    if (this.epoch !== epoch) {
      this.reset()
      this.epoch = epoch
    }
    if (!pair || !Number.isFinite(dt) || dt < 0 || !pair.every((v) => v.every(Number.isFinite))) {
      this.reset()
      return
    }
    if (
      dt > FX.trailMaxGap ||
      (this.previous &&
        pair.some((v, i) => distance(v, this.previous![i]!) > FX.trailTeleportDistance))
    ) {
      this.reset()
      dt = 0
    }
    const before = this.time
    this.time += dt
    if (active) {
      if (!this.previous) {
        this.samples = []
        this.samples.push({ time: this.time, pair })
        this.nextTime = this.time + FX.trailSampleInterval
      } else
        while (this.nextTime <= this.time + 1e-9) {
          const t = dt > 0 ? Math.max(0, Math.min(1, (this.nextTime - before) / dt)) : 1
          this.samples.push({
            time: this.nextTime,
            pair: [mix(this.previous[0], pair[0], t), mix(this.previous[1], pair[1], t)],
          })
          this.nextTime += FX.trailSampleInterval
        }
      this.previous = pair
    } else this.previous = null
    this.samples = this.samples.filter((s) => this.time - s.time < FX.trailLifetime)
  }
  points(): TrailPoint[] {
    const points: TrailPoint[] = this.previous ? [{ pair: this.previous, age: 0 }] : []
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const s = this.samples[i]!,
        age = Math.max(0, (this.time - s.time) / FX.trailLifetime)
      if (this.previous && age < 1e-6) continue
      points.push({ pair: s.pair, age })
    }
    return points
  }
}

/** Camera-plane streaks: smooth radial motion, varied tilt and density, no hard pops. */
export function windSample(index: number, time: number) {
  const angle = index * 2.39996323
  const speed = 0.7 + (index % 5) * 0.11
  const t = (((index * 0.61803398875 + time * speed) % 1) + 1) % 1
  const radius = 0.56 + 0.57 * t * t
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius,
    tilt: ((index % 3) - 1) * 0.12,
    length: 0.075 + 0.21 * t * t + (index % 4) * 0.009,
    width: 0.003 + 0.004 * t,
    alpha: Math.sin(Math.PI * t) ** 2 * (0.68 + (index % 4) * 0.09),
  }
}
