/** Fixed-tick visual events; does not drive physics or audio. Scene units, Y up. */
export type ActionVec = readonly [number, number, number]
export type ActionQuat = readonly [number, number, number, number]
export interface ActionSample {
  position: ActionVec
  orientation: { quaternion: ActionQuat }
  linearVelocity: ActionVec
  wheelsWithContact: readonly [boolean, boolean, boolean, boolean]
  hasDoubleJumped: boolean
  hasFlipped: boolean
  isFlipping: boolean
}
export const ACTION_FX = {
  doubleJump: true,
  waveDash: true,
  skidLifetime: 0.5,
  smokeLifetime: 0.38,
  skidCapacity: 8,
  smokeCapacity: 8,
  minAirTicks: 4,
  dashContactWindowTicks: 18,
  contactGraceTicks: 3,
  minDashSpeed: 5,
  maxWheelHeight: 0.38,
  skidHalfSpacing: 0.61,
  skidWidth: 0.22,
  skidLength: 3.4,
  smokeStartRadius: 0.48,
  smokeEndRadius: 1.65,
} as const
export type ActionEvent =
  | {
      kind: 'doubleJump'
      position: ActionVec
    }
  | {
      kind: 'waveDash'
      position: ActionVec
      direction: ActionVec
      strength: number
    }
const WHEEL_OFFSETS: readonly ActionVec[] = [
  [-0.62, -0.34, -0.88],
  [0.62, -0.34, -0.88],
  [-0.62, -0.34, 0.83],
  [0.62, -0.34, 0.83],
]
function rotate(v: ActionVec, q: ActionQuat): ActionVec {
  const [x, y, z, w] = q,
    [a, b, c] = v
  const tx = 2 * (y * c - z * b),
    ty = 2 * (z * a - x * c),
    tz = 2 * (x * b - y * a)
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx]
}
const add = (a: ActionVec, b: ActionVec): ActionVec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
function groundContact(s: ActionSample): ActionVec | null {
  if (rotate([0, 1, 0], s.orientation.quaternion)[1] < 0.45) return null
  const points = WHEEL_OFFSETS.flatMap((o, i) => {
    if (!s.wheelsWithContact[i]) return []
    const p = add(s.position, rotate(o, s.orientation.quaternion))
    return p[1] >= -0.2 && p[1] <= ACTION_FX.maxWheelHeight ? [p] : []
  })
  if (!points.length) return null
  return [
    points.reduce((a, p) => a + p[0], 0) / points.length,
    0.024,
    points.reduce((a, p) => a + p[2], 0) / points.length,
  ]
}
/** A near-ground dodge followed by wheel contact is a visual wave-dash candidate,
 * not a new mechanic or a native wave-dash classification. One event per dodge. */
export class VehicleActionTracker {
  private epoch = -1
  private tick = 0
  private prev: ActionSample | null = null
  private airTicks = 0
  private lastQualifiedAir = -Infinity
  private candidateUntil = -Infinity
  private queue: ActionEvent[] = []
  reset(epoch: number) {
    this.epoch = epoch
    this.tick = 0
    this.prev = null
    this.airTicks = 0
    this.lastQualifiedAir = -Infinity
    this.candidateUntil = -Infinity
    this.queue = []
  }
  private emit(e: ActionEvent) {
    if (this.queue.length === 16) this.queue.shift()
    this.queue.push(e)
  }
  sample(s: ActionSample, epoch: number) {
    if (epoch !== this.epoch) this.reset(epoch)
    this.tick++
    const prev = this.prev
    this.prev = s
    // Match RocketSim: one or two wheels may touch during a valid wave dash.
    const airborne = s.wheelsWithContact.filter(Boolean).length < 3
    if (airborne) {
      this.airTicks++
      if (this.airTicks >= ACTION_FX.minAirTicks) this.lastQualifiedAir = this.tick
    } else this.airTicks = 0
    if (!prev) return
    if (
      ACTION_FX.doubleJump &&
      s.hasDoubleJumped &&
      !prev.hasDoubleJumped &&
      !s.hasFlipped &&
      !s.isFlipping
    ) {
      this.emit({
        kind: 'doubleJump',
        position: add(s.position, rotate([0, -0.43, 0], s.orientation.quaternion)),
      })
    }
    const dodgeStart = (s.hasFlipped && !prev.hasFlipped) || (s.isFlipping && !prev.isFlipping)
    if (
      ACTION_FX.waveDash &&
      dodgeStart &&
      this.tick - this.lastQualifiedAir <= ACTION_FX.contactGraceTicks
    ) {
      this.candidateUntil = this.tick + ACTION_FX.dashContactWindowTicks
    }
    if (this.tick > this.candidateUntil) return
    const ground = groundContact(s)
    if (!ground) return
    this.candidateUntil = -Infinity
    const speed = Math.hypot(s.linearVelocity[0], s.linearVelocity[2])
    if (speed < ACTION_FX.minDashSpeed) return
    this.emit({
      kind: 'waveDash',
      position: ground,
      direction: [s.linearVelocity[0] / speed, 0, s.linearVelocity[2] / speed],
      strength: Math.min(1, speed / 28),
    })
  }
  drain(epoch: number): ActionEvent[] {
    if (epoch !== this.epoch) {
      this.reset(epoch)
      return []
    }
    return this.queue.splice(0)
  }
}
