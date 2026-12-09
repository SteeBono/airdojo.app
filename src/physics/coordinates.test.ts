import { Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { getLocalAxes } from '@/engine/orientation'
import {
  rocketSimRotMatToThreeQuaternion,
  rocketSimStateToThree,
  threeQuaternionToRocketSimRotMat,
  threeStateToRocketSim,
  UU_TO_SCENE,
  type RocketSimRigidBodyState,
  type RocketSimRotMat,
} from './coordinates'

/** RocketSim's own identity orientation (Car.h/MathTypes.h's `RotMat::GetIdentity()`): forward=+X, right=+Y, up=+Z. */
const RS_IDENTITY: RocketSimRotMat = {
  forward: { x: 1, y: 0, z: 0 },
  right: { x: 0, y: 1, z: 0 },
  up: { x: 0, y: 0, z: 1 },
}

function expectVec3Close(a: Vector3, b: Vector3, precision = 5) {
  expect(a.x).toBeCloseTo(b.x, precision)
  expect(a.y).toBeCloseTo(b.y, precision)
  expect(a.z).toBeCloseTo(b.z, precision)
}

describe('coordinates — RocketSim identity orientation', () => {

  const q = rocketSimRotMatToThreeQuaternion(RS_IDENTITY)

  it('maps RocketSim forward to world +X', () => {
    expectVec3Close(new Vector3(0, 0, -1).applyQuaternion(q), new Vector3(1, 0, 0))
  })

  it('maps RocketSim up to world +Y (unchanged)', () => {
    expectVec3Close(new Vector3(0, 1, 0).applyQuaternion(q), new Vector3(0, 1, 0))
  })

  it('maps RocketSim right to world +Z', () => {
    expectVec3Close(new Vector3(1, 0, 0).applyQuaternion(q), new Vector3(0, 0, 1))
  })

  it('is not Three.js identity — RocketSim and AirDojo rest orientations genuinely differ', () => {
    expect(Math.abs(q.w)).not.toBeCloseTo(1, 3)
  })

  it("is consistent with the engine's own forward×up=right invariant via getLocalAxes", () => {
    const axes = getLocalAxes({ quaternion: [q.x, q.y, q.z, q.w] })
    const crossed = new Vector3().crossVectors(axes.forward, axes.up)
    expectVec3Close(crossed, axes.right)
  })
})

describe('coordinates — orientation round-trip', () => {
  it('round-trips RocketSim identity through quaternion and back', () => {
    const q = rocketSimRotMatToThreeQuaternion(RS_IDENTITY)
    const rotMat = threeQuaternionToRocketSimRotMat(q)
    expectVec3Close(
      new Vector3(rotMat.forward.x, rotMat.forward.y, rotMat.forward.z),
      new Vector3(RS_IDENTITY.forward.x, RS_IDENTITY.forward.y, RS_IDENTITY.forward.z),
    )
    expectVec3Close(
      new Vector3(rotMat.up.x, rotMat.up.y, rotMat.up.z),
      new Vector3(RS_IDENTITY.up.x, RS_IDENTITY.up.y, RS_IDENTITY.up.z),
    )
    expectVec3Close(
      new Vector3(rotMat.right.x, rotMat.right.y, rotMat.right.z),
      new Vector3(RS_IDENTITY.right.x, RS_IDENTITY.right.y, RS_IDENTITY.right.z),
    )
  })

  it('round-trips an arbitrary non-identity orientation', () => {
    const original = new Quaternion().setFromAxisAngle(
      new Vector3(0.3, 0.6, 0.74162).normalize(),
      1.234,
    )
    const rotMat = threeQuaternionToRocketSimRotMat(original)
    const roundTripped = rocketSimRotMatToThreeQuaternion(rotMat)
    // Quaternions q and -q represent the same rotation — compare via |dot|.
    expect(Math.abs(original.dot(roundTripped))).toBeCloseTo(1, 5)
  })
})

describe('coordinates — full rigid-body state conversion', () => {
  const state: RocketSimRigidBodyState = {
    pos: { x: 100, y: -200, z: 93.15 },
    rotMat: RS_IDENTITY,
    vel: { x: 500, y: 0, z: -325 },
    angVel: { x: 0, y: 0, z: 2.5 },
  }

  it('scales position and linear velocity by UU_TO_SCENE, leaves angular velocity unscaled', () => {
    const AirDojo = rocketSimStateToThree(state)
    expect(UU_TO_SCENE).toBeGreaterThan(0)
    expect(UU_TO_SCENE).toBeLessThan(1) // scene units are much smaller than uu (2.6 scene-units per ~120.5 uu car length)

    // position magnitude should shrink by exactly UU_TO_SCENE (remap only permutes/signs components).
    const rsPosMag = Math.hypot(state.pos.x, state.pos.y, state.pos.z)
    const scenePosMag = Math.hypot(...AirDojo.position)
    expect(scenePosMag).toBeCloseTo(rsPosMag * UU_TO_SCENE, 5)

    const rsVelMag = Math.hypot(state.vel.x, state.vel.y, state.vel.z)
    const sceneVelMag = Math.hypot(...AirDojo.linearVelocity)
    expect(sceneVelMag).toBeCloseTo(rsVelMag * UU_TO_SCENE, 5)

    // Angular velocity (rad/s) must NOT be scaled — magnitude is preserved exactly.
    const rsAngMag = Math.hypot(state.angVel.x, state.angVel.y, state.angVel.z)
    const sceneAngMag = Math.hypot(...AirDojo.angularVelocity)
    expect(sceneAngMag).toBeCloseTo(rsAngMag, 5)
  })

  it('round-trips a full state through rocketSimStateToThree/threeStateToRocketSim', () => {
    const AirDojo = rocketSimStateToThree(state)
    const roundTripped = threeStateToRocketSim(AirDojo)

    expectVec3Close(
      new Vector3(roundTripped.pos.x, roundTripped.pos.y, roundTripped.pos.z),
      new Vector3(state.pos.x, state.pos.y, state.pos.z),
    )
    expectVec3Close(
      new Vector3(roundTripped.vel.x, roundTripped.vel.y, roundTripped.vel.z),
      new Vector3(state.vel.x, state.vel.y, state.vel.z),
    )
    expectVec3Close(
      new Vector3(roundTripped.angVel.x, roundTripped.angVel.y, roundTripped.angVel.z),
      new Vector3(state.angVel.x, state.angVel.y, state.angVel.z),
    )
  })
})
