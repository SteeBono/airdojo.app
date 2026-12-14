/** Trail samples are actual rendered ball positions, never extrapolated along velocity. */
export type BallTrailVec = readonly [number, number, number]
export const BALL_SPEED_TRAIL = {
  startKmh: 80,
  stopKmh: 76,
  lifetime: 0.32,
  sampleInterval: 1 / 120,
  maxFrameGap: 0.15,
  teleportDistance: 15,
  color: '#67c9ff',
  coreColor: '#f0faff',
  widthInRadii: 1.05,
  opacity: 0.8,
} as const
export const MAX_BALL_TRAIL_POINTS =
  Math.ceil(BALL_SPEED_TRAIL.lifetime / BALL_SPEED_TRAIL.sampleInterval) + 3
export const ballSpeedKmh = (sceneSpeed: number, uuToScene: number) =>
  (sceneSpeed / uuToScene) * 0.036
const F = BALL_SPEED_TRAIL
const dist = (a: BallTrailVec, b: BallTrailVec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
interface Sample {
  position: BallTrailVec
  time: number
}
export interface BallTrailPoint {
  position: BallTrailVec
  age: number
}
export class BallSpeedTrail {
  private time = 0
  private nextTime = 0
  private epoch: number | undefined
  private samples: Sample[] = []
  private previous: BallTrailVec | null = null
  private active = false
  reset() {
    this.samples = []
    this.previous = null
    this.active = false
    this.nextTime = this.time
  }
  advance(dt: number, position: BallTrailVec | null, speedKmh: number, epoch: number) {
    if (epoch !== this.epoch) {
      this.reset()
      this.epoch = epoch
    }
    if (
      !position ||
      !position.every(Number.isFinite) ||
      !Number.isFinite(speedKmh) ||
      !Number.isFinite(dt) ||
      dt < 0
    ) {
      this.reset()
      return
    }
    if (
      dt > F.maxFrameGap ||
      (this.previous && dist(position, this.previous) > F.teleportDistance)
    ) {
      this.reset()
      dt = 0
    }
    const before = this.time
    this.time += dt
    const wasActive = this.active
    this.active = speedKmh >= (wasActive ? F.stopKmh : F.startKmh)
    const p: BallTrailVec = [...position]
    if (this.active) {
      if (!wasActive || !this.previous) {
        this.samples = [{ position: p, time: this.time }]
        this.nextTime = this.time + F.sampleInterval
      } else
        while (this.nextTime <= this.time + 1e-9) {
          const t = dt > 0 ? Math.max(0, Math.min(1, (this.nextTime - before) / dt)) : 1
          const prev = this.previous
          this.samples.push({
            position: [
              prev[0] + (p[0] - prev[0]) * t,
              prev[1] + (p[1] - prev[1]) * t,
              prev[2] + (p[2] - prev[2]) * t,
            ],
            time: this.nextTime,
          })
          this.nextTime += F.sampleInterval
        }
    }
    this.previous = p
    this.samples = this.samples.filter((s) => this.time - s.time < F.lifetime)
  }
  points(): BallTrailPoint[] {
    const result: BallTrailPoint[] =
      this.active && this.previous ? [{ position: this.previous, age: 0 }] : []
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const s = this.samples[i]!,
        age = Math.max(0, (this.time - s.time) / F.lifetime)
      if (this.active && age < 1e-6) continue
      result.push({ position: s.position, age })
    }
    return result
  }
}
