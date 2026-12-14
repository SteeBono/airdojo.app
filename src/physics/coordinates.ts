// Convert between RocketSim Z-up units and the Three.js Y-up scene at this boundary.
import { Matrix4, Quaternion, Vector3 } from 'three'
import { fromQuaternion, toQuaternion } from '@/engine/orientation'
import type { Orientation, Vector3Tuple } from '@/engine/types'

/** Real Octane hitbox length, uu (`CarConfig.cpp`'s `HITBOX_SIZES[OCTANE].x`). Fennec shares this exactly in real Rocket League. */
export const OCTANE_LENGTH_UU = 120.507

export const SCENE_VEHICLE_LENGTH = 2.6

export const UU_TO_SCENE = SCENE_VEHICLE_LENGTH / OCTANE_LENGTH_UU
const SCENE_TO_UU = 1 / UU_TO_SCENE
export const OCTANE_REST_HEIGHT_SCENE = 0.367473791689179

export interface RocketSimVec3 {
  x: number
  y: number
  z: number
}

/** RocketSim's own local-axis triple, cyclic as forward×right=up (NOT AirDojo's forward×up=right). */
export interface RocketSimRotMat {
  forward: RocketSimVec3
  right: RocketSimVec3
  up: RocketSimVec3
}

/** Shape read directly off the WASM telemetry buffer (see telemetry.ts) — RocketSim's own units (uu, uu/s, rad/s). */
export interface RocketSimRigidBodyState {
  pos: RocketSimVec3
  rotMat: RocketSimRotMat
  vel: RocketSimVec3
  angVel: RocketSimVec3
}

/** AirDojo's own units (scene units, rad/s) and types (reuses engine/types.ts, matching spatialPhysics.ts's shape). */
export interface AirDojoRigidBodyState {
  position: Vector3Tuple
  orientation: Orientation
  linearVelocity: Vector3Tuple
  angularVelocity: Vector3Tuple
}

function remapRSVectorToThree(v: RocketSimVec3): Vector3 {
  return new Vector3(v.x, v.z, -v.y)
}

function remapThreeVectorToRS(v: Vector3): RocketSimVec3 {
  return { x: v.x, y: -v.z, z: v.y }
}

export function rocketSimRotMatToThreeQuaternion(rotMat: RocketSimRotMat): Quaternion {
  const threeForward = remapRSVectorToThree(rotMat.forward).normalize()
  const threeUp = remapRSVectorToThree(rotMat.up).normalize()
  const threeRight = new Vector3().crossVectors(threeForward, threeUp)

  // Local axes -> world-space columns: local +X = right, local +Y = up,
  // local +Z = -forward (AirDojo's forward is local -Z — conventions.ts).
  const basis = new Matrix4().makeBasis(threeRight, threeUp, threeForward.clone().negate())
  return new Quaternion().setFromRotationMatrix(basis)
}

/** Inverse of `rocketSimRotMatToThreeQuaternion` — needed to feed AirDojo-authored scenarios back into RocketSim. */
export function threeQuaternionToRocketSimRotMat(q: Quaternion): RocketSimRotMat {
  const threeForward = new Vector3(0, 0, -1).applyQuaternion(q)
  const threeUp = new Vector3(0, 1, 0).applyQuaternion(q)
  const rsForward = remapThreeVectorToRS(threeForward)
  const rsUp = remapThreeVectorToRS(threeUp)
  // RocketSim's cyclic rule is forward×right=up, i.e. right = up×forward.
  const rsRight = new Vector3(rsUp.x, rsUp.y, rsUp.z).cross(
    new Vector3(rsForward.x, rsForward.y, rsForward.z),
  )
  return {
    forward: rsForward,
    right: {
      x: rsRight.x,
      y: rsRight.y,
      z: rsRight.z,
    },
    up: rsUp,
  }
}

/** Converts one RocketSim rigid-body state (uu, Z-up) into AirDojo's own units/types (scene units, Three.js quaternion). */
export function rocketSimStateToThree(state: RocketSimRigidBodyState): AirDojoRigidBodyState {
  const position = remapRSVectorToThree(state.pos).multiplyScalar(UU_TO_SCENE)
  const linearVelocity = remapRSVectorToThree(state.vel).multiplyScalar(UU_TO_SCENE)
  // Angular velocity is scale-invariant (rad/s) — no UU_TO_SCENE factor.
  const angularVelocity = remapRSVectorToThree(state.angVel)
  const quaternion = rocketSimRotMatToThreeQuaternion(state.rotMat)
  return {
    position: [position.x, position.y, position.z],
    orientation: fromQuaternion(quaternion),
    linearVelocity: [linearVelocity.x, linearVelocity.y, linearVelocity.z],
    angularVelocity: [angularVelocity.x, angularVelocity.y, angularVelocity.z],
  }
}

/** Inverse of `rocketSimStateToThree` — needed to set a car's initial/scripted state from AirDojo-side code. */
export function threeStateToRocketSim(state: AirDojoRigidBodyState): RocketSimRigidBodyState {
  const posThree = new Vector3(...state.position).multiplyScalar(SCENE_TO_UU)
  const velThree = new Vector3(...state.linearVelocity).multiplyScalar(SCENE_TO_UU)
  const angVelThree = new Vector3(...state.angularVelocity)
  return {
    pos: remapThreeVectorToRS(posThree),
    vel: remapThreeVectorToRS(velThree),
    angVel: remapThreeVectorToRS(angVelThree),
    rotMat: threeQuaternionToRocketSimRotMat(toQuaternion(state.orientation)),
  }
}
