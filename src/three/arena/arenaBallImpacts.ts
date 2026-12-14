import { ARENA } from '@/physics/arenaGeometry'
import type { NativeBallImpact, BallImpactVector } from '@/physics/ballImpactTelemetry'
import { arenaSurfaceLayout } from './arenaSurfaceLayout'

export const BALL_IMPACT_FX = {
  minApproachUU: 110,
  minDeltaUU: 80,
  cooldownTicks: 8,
  mergeDistanceUU: 180,
  maxQueued: 12,
  maxRings: 12,
  maxDebris: 96,
  ringStartUU: 18,
  ringEndUU: 82,
  ringLifetimeSec: 0.22,
  ringOpacity: 0.65,
  debrisCount: 8,
  debrisLifetimeSec: 0.32,
  carMinApproachUU: 25,
  carMinDeltaUU: 15,
  carCooldownTicks: 8,
  carRingStartUU: 12,
  carRingEndUU: 55,
  carRingLifetimeSec: 0.18,
  carRingOpacity: 0.85,
} as const
// Independent presentation thresholds: soft bounces can be audible without
// spawning a ring or turf particles. Native capture still rejects rest/roll.
export const BALL_BOUNCE_AUDIO = { minApproachUU: 40, minDeltaUU: 50 } as const
export type ImpactSurface = 'grass' | 'bank' | 'wall' | 'ceiling' | 'goalFloor' | 'car'
export interface BallImpact {
  point: BallImpactVector
  normal: BallImpactVector
  strength: number
  surface: ImpactSurface
  nativeCarId?: number
}
const dot = (a: BallImpactVector, b: BallImpactVector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const distance = (a: BallImpactVector, b: BallImpactVector) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
let layout: ReturnType<typeof arenaSurfaceLayout> | undefined
/** Visual material classification only: the native point and normal are never reconstructed. */
export function classifyImpact(point: BallImpactVector, normal: BallImpactVector): ImpactSurface {
  if (normal[2] < -0.65 && point[2] > ARENA.goalHeight) return 'ceiling'
  if (point[2] > ARENA.floorRadius + 5 || normal[2] < 0.015) return 'wall'
  if (Math.abs(point[1]) >= ARENA.halfLength && point[2] < 5 && normal[2] > 0.95) return 'goalFloor'
  if (point[2] > 5 || normal[2] < 0.95) return 'bank'
  layout ??= arenaSurfaceLayout(ARENA)
  const q = layout.project(point[0], point[1])
  return q.inset < q.radius + q.apron - 1 ? 'bank' : 'grass'
}
/** Consumes the actual native events once per fixed tick. Merge adjacent triangle
 * contacts, retain distinct corner contacts, and suppress persistent low-energy touches. */
export class ArenaBallImpactTracker {
  private epoch = -1
  private tick = 0
  private recent: Array<BallImpact & { tick: number }> = []
  private queue: BallImpact[] = []
  private audioRecent: Array<BallImpact & { tick: number }> = []
  private audioQueue: BallImpact[] = []
  reset(epoch: number) {
    this.epoch = epoch
    this.tick = 0
    this.recent = []
    this.queue = []
    this.audioRecent = []
    this.audioQueue = []
  }
  sample(contacts: readonly NativeBallImpact[], epoch: number) {
    if (epoch !== this.epoch) this.reset(epoch)
    this.tick++
    const cooldown = (e: BallImpact & { tick: number }) =>
      this.tick - e.tick <
      (e.nativeCarId ? BALL_IMPACT_FX.carCooldownTicks : BALL_IMPACT_FX.cooldownTicks)
    this.recent = this.recent.filter(cooldown)
    this.audioRecent = this.audioRecent.filter(cooldown)
    const sorted = [...contacts].sort((a, b) => b.normalDeltaSpeedUU - a.normalDeltaSpeedUU)
    for (const c of sorted) {
      const carHit = !!c.nativeCarId
      const strong = carHit
        ? c.approachSpeedUU >= BALL_IMPACT_FX.carMinApproachUU &&
          (c.normalDeltaSpeedUU >= BALL_IMPACT_FX.carMinDeltaUU || c.normalImpulseBT > 0)
        : c.approachSpeedUU >= BALL_IMPACT_FX.minApproachUU &&
          c.normalDeltaSpeedUU >= BALL_IMPACT_FX.minDeltaUU
      // Only real upward-facing floor contacts get the lower sound threshold.
      const softFloor =
        !carHit &&
        c.point[2] < 5 &&
        c.normal[2] > 0.95 &&
        c.approachSpeedUU >= BALL_BOUNCE_AUDIO.minApproachUU &&
        c.normalDeltaSpeedUU >= BALL_BOUNCE_AUDIO.minDeltaUU
      if (!strong && !softFloor) continue
      const impact: BallImpact = carHit
        ? {
            point: c.point,
            normal: c.normal,
            strength: Math.max(c.normalDeltaSpeedUU, c.approachSpeedUU),
            surface: 'car',
            nativeCarId: c.nativeCarId,
          }
        : {
            point: c.point,
            normal: c.normal,
            strength: c.normalDeltaSpeedUU,
            surface: classifyImpact(c.point, c.normal),
          }
      const enqueue = (recent: Array<BallImpact & { tick: number }>, queue: BallImpact[]) => {
        if (
          recent.some(
            (e) =>
              e.nativeCarId === c.nativeCarId &&
              (carHit ||
                (dot(e.normal, c.normal) > 0.8 &&
                  distance(e.point, c.point) < BALL_IMPACT_FX.mergeDistanceUU)),
          )
        )
          return
        recent.push({ ...impact, tick: this.tick })
        if (queue.length === BALL_IMPACT_FX.maxQueued) queue.shift()
        queue.push(impact)
      }
      if (strong) enqueue(this.recent, this.queue)
      enqueue(this.audioRecent, this.audioQueue)
    }
  }
  drainAudio(epoch: number): BallImpact[] {
    if (epoch !== this.epoch) {
      this.reset(epoch)
      return []
    }
    return this.audioQueue.splice(0)
  }
  drain(epoch: number): BallImpact[] {
    if (epoch !== this.epoch) {
      this.reset(epoch)
      return []
    }
    return this.queue.splice(0)
  }
}
