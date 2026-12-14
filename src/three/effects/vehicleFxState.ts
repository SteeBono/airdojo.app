/** Scene-space effects, independent of Three, the renderer and the physics solver. */
type Vec = readonly [number, number, number]
type Contacts = readonly [boolean, boolean, boolean, boolean]
export const VEHICLE_FX = {
  supersonic: true,
  wind: true,
  landing: true,
  flame: true,
  trailHalfWidth: 0.72,
  trailStart: 1.04,
  trailHeight: 0.03,
  trailWidth: 0.105,
  trailColor: '#e6e6e6ff',
  trailCoreColor: '#d9f4ff',
  trailLifetime: 0.18,
  trailSampleInterval: 1 / 120,
  trailMaxGap: 0.15,
  trailTeleportDistance: 12,
  windCount: 14,
  windOpacity: 0.17,
  windColor: '#d9f4ff',
  minLandingSpeed: 2.5,
  minAirTicks: 5,
  landingParticlesPerWheel: 6,
  landingCapacity: 72,
} as const
export interface LandingSample {
  position: Vec
  orientation: { quaternion: readonly [number, number, number, number] }
  linearVelocity: Vec
  wheelsWithContact: Contacts
}
export interface WheelLanding {
  position: Vec
  strength: number
  wheel: number
}
// Nominal visual offsets relative to the Octane origin (scene units); no claim
// that these are Bullet raycast points. Contact timing comes from native flags.
export const WHEEL_OFFSETS: readonly Vec[] = [
  [-0.62, -0.34, -0.88],
  [0.62, -0.34, -0.88],
  [-0.62, -0.34, 0.83],
  [0.62, -0.34, 0.83],
]
function rotate(v: Vec, q: LandingSample['orientation']['quaternion']): Vec {
  const [x, y, z, w] = q,
    [a, b, c] = v
  const tx = 2 * (y * c - z * b),
    ty = 2 * (z * a - x * c),
    tz = 2 * (x * b - y * a)
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx]
}
export class WheelLandingTracker {
  private epoch = -1
  private air = [0, 0, 0, 0]
  private previous: LandingSample | null = null
  private recentFallSpeed = 0
  private fallAge = 100
  private queue: WheelLanding[] = []
  reset(epoch: number) {
    this.epoch = epoch
    this.air.fill(0)
    this.previous = null
    this.queue = []
    this.recentFallSpeed = 0
    this.fallAge = 100
  }
  sample(s: LandingSample, epoch: number) {
    if (epoch !== this.epoch) this.reset(epoch)
    if (!this.previous) {
      this.previous = s
      return
    }
    const up = rotate([0, 1, 0], s.orientation.quaternion)
    const falling = Math.max(0, -this.previous.linearVelocity[1])
    if (falling >= VEHICLE_FX.minLandingSpeed) {
      this.recentFallSpeed = falling
      this.fallAge = 0
    } else this.fallAge++
    const speed = this.fallAge <= 8 ? Math.max(falling, this.recentFallSpeed) : falling
    for (let i = 0; i < 4; i++) {
      if (!s.wheelsWithContact[i]) {
        this.air[i] = Math.min(120, this.air[i]! + 1)
        continue
      }
      if (
        this.air[i]! >= VEHICLE_FX.minAirTicks &&
        speed >= VEHICLE_FX.minLandingSpeed &&
        up[1] > 0.55
      ) {
        const p = rotate(WHEEL_OFFSETS[i]!, s.orientation.quaternion)
        const y = s.position[1] + p[1]
        if (y >= -0.18 && y <= 0.38) {
          this.queue.push({
            position: [s.position[0] + p[0], 0.035, s.position[2] + p[2]],
            strength: Math.min(1, speed / 12),
            wheel: i,
          })
          if (this.queue.length > 16) this.queue.shift()
        }
      }
      this.air[i] = 0
    }
    this.previous = s
  }
  drain(epoch: number) {
    if (epoch !== this.epoch) {
      this.reset(epoch)
      return []
    }
    return this.queue.splice(0)
  }
}
export function activeSpeedFx(ready: boolean, running: boolean, supersonic: boolean) {
  return ready && running && supersonic
}
