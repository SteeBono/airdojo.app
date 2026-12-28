import { PerspectiveCamera, type Camera, Quaternion, Vector3, type Object3D } from 'three'
import { UU_TO_SCENE, type AirDojoRigidBodyState } from './coordinates'
import { goalCrossing, type PredictedGoal } from './shotPrediction'

export const REPLAY_HZ = 120
export const MAX_REPLAY_SECONDS = 10
const VIEW = 14 // position + quaternion for each of the two bodies
const STRIDE = VIEW + 8 // car-relative camera offset, orientation and vertical FOV
// Include the first part of the follow-through even at the maximum pre-goal duration.
const FOLLOW_TICKS = Math.round(0.65 * REPLAY_HZ)
const CAPACITY = MAX_REPLAY_SECONDS * REPLAY_HZ + FOLLOW_TICKS + 1

export interface GoalClip {
  outcome: PredictedGoal['outcome']
  origin: [number, number, number]
  speedKmh: number
  seconds: number
  followSeconds: number
  history: GoalHistory
}

/** One bounded ring per Free Play session. After a goal, keep live play running before releasing one clip. */
export class GoalHistory {
  private readonly data = new Float32Array(CAPACITY * STRIDE)
  private readonly rotation = new Quaternion()
  private readonly position = new Vector3()
  private readonly offset = new Vector3()
  private unframed = 0
  private hasView = false
  private cursor = 0
  private count = 0
  private carId = -1
  private ballId = -1
  private frozen = false
  private pending: GoalClip | null = null
  private ticksLeft = 0
  private followTicks = 0
  private elapsedTicks = 0

  get celebration() {
    return this.pending
  }
  get celebrationSeconds() {
    return this.elapsedTicks / REPLAY_HZ
  }

  clear() {
    this.unframed = 0
    this.hasView = false
    this.elapsedTicks = 0
    this.count = 0
    this.cursor = 0
    this.frozen = false
    this.pending = null
  }

  record(
    car: AirDojoRigidBodyState,
    ball: AirDojoRigidBodyState,
    carId: number,
    ballId: number,
    radius: number,
    seconds: number,
    delay = 0,
  ): GoalClip | null {
    if (this.frozen) return null
    if (!Number.isFinite(seconds) || seconds <= 0) {
      this.clear()
      return null
    }
    if (this.carId !== carId || this.ballId !== ballId) {
      this.clear()
      this.carId = carId
      this.ballId = ballId
    }
    // A pause stops physics ticks. A reset, placement or disabled replay cancels this wait.
    if (this.pending) {
      this.elapsedTicks++
      if (this.followTicks > 0) {
        this.append(car, ball)
        this.followTicks--
      }
      if (--this.ticksLeft > 0) return null
      this.frozen = true
      const clip = this.pending
      this.pending = null
      return clip
    }
    const last = ((this.cursor + CAPACITY - 1) % CAPACITY) * STRIDE + 7
    const [x, y, z] = ball.position
    // The shared goal test expects native Z-up units. Scene -Z points towards orange.
    const goal =
      this.count > 0
        ? goalCrossing(
            this.data[last]! / UU_TO_SCENE,
            -this.data[last + 2]! / UU_TO_SCENE,
            this.data[last + 1]! / UU_TO_SCENE,
            x / UU_TO_SCENE,
            -z / UU_TO_SCENE,
            y / UU_TO_SCENE,
            radius / UU_TO_SCENE,
            1,
            REPLAY_HZ,
          )
        : null
    this.append(car, ball)
    if (!goal) return null

    this.ticksLeft = Number.isFinite(delay) ? Math.max(0, Math.round(delay * REPLAY_HZ)) : 0
    this.followTicks = Math.min(FOLLOW_TICKS, this.ticksLeft)
    this.count = Math.min(this.count, Math.round(seconds * REPLAY_HZ) + 1)
    const clip: GoalClip = {
      origin: [x, y, z],
      history: this,
      outcome: goal.outcome,
      speedKmh: Math.round((Math.hypot(...ball.linearVelocity) * 0.036) / UU_TO_SCENE),
      seconds: (this.count - 1) / REPLAY_HZ,
      followSeconds: this.followTicks / REPLAY_HZ,
    }
    if (this.ticksLeft > 0) {
      this.pending = clip
      return null
    }
    this.frozen = true
    return clip
  }

  private append(car: AirDojoRigidBodyState, ball: AirDojoRigidBodyState) {
    const base = this.cursor * STRIDE
    this.data.set(car.position, base)
    this.data.set(car.orientation.quaternion, base + 3)
    this.data.set(ball.position, base + 7)
    this.data.set(ball.orientation.quaternion, base + 10)
    this.unframed = Math.min(CAPACITY, this.unframed + 1)
    this.cursor = (this.cursor + 1) % CAPACITY
    this.count = Math.min(CAPACITY, this.count + 1)
  }

  // ChaseCamera runs once per rendered frame, after zero or more 120 Hz steps.
  // Fill the new ticks from the last displayed view. A relative offset avoids
  // one frame of camera lag when vehicle interpolation is enabled.
  captureView(camera: Camera, vehicle: Object3D) {
    const steps = this.unframed
    if (!steps || !(camera instanceof PerspectiveCamera)) return
    const first = (this.cursor + CAPACITY - steps) % CAPACITY
    const previous = ((first + CAPACITY - 1) % CAPACITY) * STRIDE + VIEW
    this.offset.subVectors(camera.position, vehicle.position)
    const blend =
      this.hasView &&
      steps < CAPACITY &&
      this.position.fromArray(this.data, previous).dot(this.offset) > 0
    for (let i = 0; i < steps; i++) {
      const base = ((first + i) % CAPACITY) * STRIDE + VIEW
      if (blend) {
        const t = (i + 1) / steps
        this.position.fromArray(this.data, previous).lerp(this.offset, t).toArray(this.data, base)
        this.rotation
          .fromArray(this.data, previous + 3)
          .slerp(camera.quaternion, t)
          .toArray(this.data, base + 3)
        this.data[base + 7] = this.data[previous + 7]! * (1 - t) + camera.fov * t
      } else {
        this.offset.toArray(this.data, base)
        camera.quaternion.toArray(this.data, base + 3)
        this.data[base + 7] = camera.fov
      }
    }
    this.hasView = true
    this.unframed = 0
  }

  sample(time: number, vehicle: Object3D, ball: Object3D, camera?: Camera) {
    if (!this.frozen) return
    const tick = Math.max(0, Math.min(this.count - 1, time * REPLAY_HZ))
    const index = Math.floor(tick)
    const a = (this.cursor - this.count + CAPACITY + index) % CAPACITY
    const b = index + 1 < this.count ? (a + 1) % CAPACITY : a
    this.pose(vehicle, a * STRIDE, b * STRIDE, tick - index)
    this.pose(ball, a * STRIDE + 7, b * STRIDE + 7, tick - index)
    if (camera instanceof PerspectiveCamera && this.hasView) {
      const from = a * STRIDE + VIEW
      const to = b * STRIDE + VIEW
      // A rear-view switch must cut directly instead of crossing through the car.
      const alpha =
        this.position.fromArray(this.data, from).dot(this.offset.fromArray(this.data, to)) > 0
          ? tick - index
          : 0
      this.pose(camera, from, to, alpha)
      camera.position.add(vehicle.position)
      const fov = this.data[from + 7]! * (1 - alpha) + this.data[to + 7]! * alpha
      if (camera.fov !== fov) {
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
    }
  }

  private pose(group: Object3D, a: number, b: number, alpha: number) {
    group.position.fromArray(this.data, a).lerp(this.position.fromArray(this.data, b), alpha)
    group.quaternion
      .fromArray(this.data, a + 3)
      .slerp(this.rotation.fromArray(this.data, b + 3), alpha)
      .normalize()
  }
}
