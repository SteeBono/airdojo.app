/** All positions, velocities and offsets are expressed in Three scene units. */
export type FlameVec = readonly [number, number, number]
export interface BoostNozzleConfig {
  count: 1 | 2
  height: number
  rearOffset: number
  /** Distance of EACH nozzle from the center. Total separation is 2 * halfSpacing. */
  halfSpacing: number
}

// Model-local axes after visual alignment: +X right, +Y up, +Z exhaust.
// Initial visual tuning values, not measurements of the GLB meshes.
export const BOOST_NOZZLES = {
  brixen: {
    count: 2,
    height: -0.05,
    rearOffset: 1.05,
    halfSpacing: 0.25,
  },
  ryvex: {
    count: 1,
    height: 0,
    rearOffset: 1.35,
    halfSpacing: 0.34,
  },
  procedural: {
    count: 1,
    height: 0,
    rearOffset: 1.34,
    halfSpacing: 0.34,
  },
} as const satisfies Record<string, BoostNozzleConfig>

export function nozzleOffsets(config: BoostNozzleConfig, override?: FlameVec): readonly FlameVec[] {
  if (override) return [override]
  const { count, height, rearOffset, halfSpacing } = config
  return count === 2
    ? [
        [-halfSpacing, height, rearOffset],
        [halfSpacing, height, rearOffset],
      ]
    : [[0, height, rearOffset]]
}

export const FLAME_TRAIL = {
  sampleInterval: 1 / 120,
  lifetime: 0.52,
  exhaustSpeed: 14,
  velocityInheritance: 0.12,
  nozzleRadius: 0.105,
  maxRadius: 0.36,
  teleportDistance: 12,
  maxFrameGap: 0.15,
} as const

export interface FlamePose {
  active: boolean
  position: FlameVec
  direction: FlameVec
  velocity: FlameVec
}
interface Sample {
  time: number
  position: FlameVec
  velocity: FlameVec
  stream: number
}
export interface FlamePoint {
  position: FlameVec
  age: number
  radius: number
  stream: number
}
const mix = (a: FlameVec, b: FlameVec, t: number): FlameVec => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const len = (v: FlameVec) => Math.hypot(...v)
const distance = (a: FlameVec, b: FlameVec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const copy = (v: FlameVec): FlameVec => [v[0], v[1], v[2]]
const normalized = (v: FlameVec, fallback: FlameVec): FlameVec => {
  const l = len(v)
  return l > 1e-6 ? [v[0] / l, v[1] / l, v[2] / l] : copy(fallback)
}

/** Each emitted sample keeps its own world-space position and exhaust velocity.
 * No sample is subsequently rotated by the car. New boost bursts use separate streams.
 */
export class FlameTrail {
  private time = 0
  private nextTime = 0
  private stream = 0
  private samples: Sample[] = []
  private previous: FlamePose | null = null
  private epoch: number | undefined
  get clock() {
    return this.time
  }
  reset() {
    this.samples = []
    this.previous = null
    this.nextTime = this.time
    this.stream++
  }
  private emit(time: number, position: FlameVec, direction: FlameVec, velocity: FlameVec) {
    const d = normalized(direction, [0, 0, 1])
    const s = FLAME_TRAIL.exhaustSpeed,
      k = FLAME_TRAIL.velocityInheritance
    this.samples.push({
      time,
      position: copy(position),
      velocity: [
        d[0] * s + velocity[0] * k,
        d[1] * s + velocity[1] * k,
        d[2] * s + velocity[2] * k,
      ],
      stream: this.stream,
    })
  }
  advance(dt: number, pose: FlamePose | null, epoch: number) {
    if (epoch !== this.epoch) {
      this.reset()
      this.epoch = epoch
    }
    if (
      !pose ||
      !Number.isFinite(dt) ||
      dt < 0 ||
      ![...pose.position, ...pose.direction, ...pose.velocity].every(Number.isFinite) ||
      len(pose.direction) < 1e-6
    ) {
      this.reset()
      return
    }
    if (
      dt > FLAME_TRAIL.maxFrameGap ||
      (this.previous &&
        distance(pose.position, this.previous.position) > FLAME_TRAIL.teleportDistance)
    ) {
      this.reset()
      dt = 0
    }
    const before = this.time
    this.time += dt
    const prev = this.previous
    if (pose.active) {
      if (!prev?.active) {
        this.stream++
        this.emit(this.time, pose.position, pose.direction, pose.velocity)
        this.nextTime = this.time + FLAME_TRAIL.sampleInterval
      } else {
        while (this.nextTime <= this.time + 1e-9) {
          const t = dt > 0 ? Math.max(0, Math.min(1, (this.nextTime - before) / dt)) : 1
          this.emit(
            this.nextTime,
            mix(prev.position, pose.position, t),
            normalized(mix(prev.direction, pose.direction, t), pose.direction),
            mix(prev.velocity, pose.velocity, t),
          )
          this.nextTime += FLAME_TRAIL.sampleInterval
        }
      }
    }
    this.previous = {
      active: pose.active,
      position: copy(pose.position),
      direction: copy(pose.direction),
      velocity: copy(pose.velocity),
    }
    this.samples = this.samples.filter((s) => this.time - s.time < FLAME_TRAIL.lifetime)
  }
  points(): FlamePoint[] {
    const result: FlamePoint[] = []
    const head = this.previous
    if (head?.active) {
      result.push({
        position: copy(head.position),
        age: 0,
        radius: FLAME_TRAIL.nozzleRadius,
        stream: this.stream,
      })
    }
    for (let i = this.samples.length - 1; i >= 0; i--) {
      const s = this.samples[i]!
      const elapsed = Math.max(0, this.time - s.time)
      // The exact rendered nozzle is the head, not an almost-coincident interpolated sample.
      if (head?.active && s.stream === this.stream && elapsed <= 1e-6) continue
      const age = Math.min(1, elapsed / FLAME_TRAIL.lifetime)
      const radius =
        (FLAME_TRAIL.nozzleRadius +
          (FLAME_TRAIL.maxRadius - FLAME_TRAIL.nozzleRadius) *
            Math.sin(Math.PI * Math.min(1, age * 1.25))) *
        Math.pow(1 - age, 0.65)
      result.push({
        position: [
          s.position[0] + s.velocity[0] * elapsed,
          s.position[1] + s.velocity[1] * elapsed,
          s.position[2] + s.velocity[2] * elapsed,
        ],
        age,
        radius,
        stream: s.stream,
      })
    }
    return result
  }
}
