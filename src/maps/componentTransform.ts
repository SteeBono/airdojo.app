import { Matrix4, Quaternion, Vector3 } from 'three'
import { angleBetweenAxesDeg, getLocalAxes, toQuaternion } from '@/engine/orientation'
import type { Orientation, Vector3Tuple } from '@/engine/types'
import {
  rocketSimStateToThree,
  type RocketSimRigidBodyState,
  type RocketSimRotMat,
} from '@/physics/coordinates'
import type { Quat, RequiredOrientation, SpawnPoint, TriggerVolumeComponent, Vec3 } from './types'

/**
 * Derives a RocketSim-style (forward, right, up) basis from a component's authored quaternion, by
 * applying it to RocketSim's own canonical local axes — see this module's doc comment for why no
 * AirDojo/Three semantic remap happens here (unlike `coordinates.ts`'s car-state conversion, which
 * does need one). Reuses `engine/orientation.ts`'s `toQuaternion` purely for its `[x,y,z,w] ->
 * THREE.Quaternion` plumbing (the quaternion component *order*, not the orientation semantics).
 */
export function nativeRotationToRocketSimRotMat(rotation: Quat): RocketSimRotMat {
  const q = toQuaternion({ quaternion: rotation })
  const forward = new Vector3(1, 0, 0).applyQuaternion(q)
  const right = new Vector3(0, 1, 0).applyQuaternion(q)
  const up = new Vector3(0, 0, 1).applyQuaternion(q)
  return {
    forward: {
      x: forward.x,
      y: forward.y,
      z: forward.z,
    },
    right: { x: right.x, y: right.y, z: right.z },
    up: { x: up.x, y: up.y, z: up.z },
  }
}

export function basisToNativeRotation(forward: Vector3, right: Vector3, up: Vector3): Quat {
  const m = new Matrix4().set(
    forward.x,
    right.x,
    up.x,
    0,
    forward.y,
    right.y,
    up.y,
    0,
    forward.z,
    right.z,
    up.z,
    0,
    0,
    0,
    0,
    1,
  )
  const q = new Quaternion().setFromRotationMatrix(m)
  return [q.x, q.y, q.z, q.w]
}

export interface NativeComponentThreeTransform {
  /** Scene units, Three.js Y-up. */
  position: Vector3Tuple
  orientation: Orientation
}

/**
 * Converts a component's authored (uu, RocketSim-space) position+rotation into AirDojo's own
 * scene-unit/Three.js representation, by reusing `rocketSimStateToThree()` verbatim (treating the
 * static component as a zero-velocity rigid body) — the same function `engine.ts`'s telemetry
 * conversion already uses for the car itself, so a Ring's render transform and a car's render
 * transform are never derived by two different code paths.
 */
export function nativeTransformToThree(transform: {
  position: Vec3
  rotation: Quat
}): NativeComponentThreeTransform {
  const rotMat = nativeRotationToRocketSimRotMat(transform.rotation)
  const state: RocketSimRigidBodyState = {
    pos: {
      x: transform.position[0],
      y: transform.position[1],
      z: transform.position[2],
    },
    rotMat,
    vel: { x: 0, y: 0, z: 0 },
    angVel: { x: 0, y: 0, z: 0 },
  }
  const { position, orientation } = rocketSimStateToThree(state)
  return { position, orientation }
}

/** A pure-yaw rotation about this schema's physics-native up axis (0,0,1) — the same axis
 * `nativeRotationToRocketSimRotMat` applies quaternions against. */
function yawDegToNativeRotation(yawDeg: number): Quat {
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), (yawDeg * Math.PI) / 180)
  return [q.x, q.y, q.z, q.w]
}

export function spawnPointToThree(spawnPoint: SpawnPoint): NativeComponentThreeTransform {
  return nativeTransformToThree({
    position: spawnPoint.position,
    rotation: yawDegToNativeRotation(spawnPoint.yawDeg),
  })
}

export function checkpointRespawnTransform(
  trigger: TriggerVolumeComponent,
  clearanceUU: number,
): NativeComponentThreeTransform {
  const rotMat = nativeRotationToRocketSimRotMat(trigger.transform.rotation)
  const yawRad = Math.atan2(rotMat.forward.y, rotMat.forward.x)
  const position: Vec3 = [
    trigger.transform.position[0],
    trigger.transform.position[1],
    trigger.transform.position[2] + clearanceUU,
  ]
  return nativeTransformToThree({
    position,
    rotation: yawDegToNativeRotation((yawRad * 180) / Math.PI),
  })
}

export function checkpointOrientationErrorDeg(
  trigger: TriggerVolumeComponent,
  carOrientation: Orientation,
  axis: RequiredOrientation['axis'],
): number {
  const triggerOrientation = nativeTransformToThree(trigger.transform).orientation
  return angleBetweenAxesDeg(
    getLocalAxes(triggerOrientation)[axis],
    getLocalAxes(carOrientation)[axis],
  )
}
