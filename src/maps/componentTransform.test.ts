import { Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { toQuaternion } from '@/engine/orientation'
import { rocketSimRotMatToThreeQuaternion, rocketSimStateToThree } from '@/physics/coordinates'
import { buildTorusGeometry, physicsLocalToThreeLocal } from './geometry'
import {
  basisToNativeRotation,
  nativeRotationToRocketSimRotMat,
  nativeTransformToThree,
} from './componentTransform'
import type { Quat } from './types'

describe('nativeRotationToRocketSimRotMat', () => {
  it('is the identity basis for the identity quaternion', () => {
    const rotMat = nativeRotationToRocketSimRotMat([0, 0, 0, 1])
    expect(rotMat.forward).toEqual({ x: 1, y: 0, z: 0 })
    expect(rotMat.right).toEqual({ x: 0, y: 1, z: 0 })
    expect(rotMat.up).toEqual({ x: 0, y: 0, z: 1 })
  })
})

describe('basisToNativeRotation', () => {
  it('round-trips the identity basis back to the identity quaternion', () => {
    const rotation = basisToNativeRotation(
      new Vector3(1, 0, 0),
      new Vector3(0, 1, 0),
      new Vector3(0, 0, 1),
    )
    expect(rotation[0]).toBeCloseTo(0, 6)
    expect(rotation[1]).toBeCloseTo(0, 6)
    expect(rotation[2]).toBeCloseTo(0, 6)
    expect(rotation[3]).toBeCloseTo(1, 6)
  })

  it('round-trips an arbitrary orthonormal basis through nativeRotationToRocketSimRotMat', () => {
    const forward = new Vector3(1, 2, 3).normalize()
    const referenceUp = new Vector3(0, 0, 1)
    const right = new Vector3().crossVectors(referenceUp, forward).normalize()
    const up = new Vector3().crossVectors(forward, right).normalize()

    const rotation = basisToNativeRotation(forward, right, up)
    const rotMat = nativeRotationToRocketSimRotMat(rotation)

    expect(rotMat.forward.x).toBeCloseTo(forward.x, 5)
    expect(rotMat.forward.y).toBeCloseTo(forward.y, 5)
    expect(rotMat.forward.z).toBeCloseTo(forward.z, 5)
    expect(rotMat.right.x).toBeCloseTo(right.x, 5)
    expect(rotMat.right.y).toBeCloseTo(right.y, 5)
    expect(rotMat.right.z).toBeCloseTo(right.z, 5)
    expect(rotMat.up.x).toBeCloseTo(up.x, 5)
    expect(rotMat.up.y).toBeCloseTo(up.y, 5)
    expect(rotMat.up.z).toBeCloseTo(up.z, 5)
  })
})

describe('nativeTransformToThree', () => {
  it('matches rocketSimStateToThree directly for a zero-rotation component (regression guard)', () => {
    const position: [number, number, number] = [1000, 0, 300]
    const result = nativeTransformToThree({ position, rotation: [0, 0, 0, 1] })
    const expected = rocketSimStateToThree({
      pos: { x: 1000, y: 0, z: 300 },
      rotMat: {
        forward: { x: 1, y: 0, z: 0 },
        right: { x: 0, y: 1, z: 0 },
        up: { x: 0, y: 0, z: 1 },
      },
      vel: { x: 0, y: 0, z: 0 },
      angVel: { x: 0, y: 0, z: 0 },
    })
    expect(result.position).toEqual(expected.position)
    expect(result.orientation).toEqual(expected.orientation)
  })
})

describe('Ring geometry: render path consumes the exact same buffer as the physics path', () => {
  it('round-trips buildTorusGeometry() output through the render-local permutation', () => {
    const { positions: localBuffer } = buildTorusGeometry(300, 40, 6, 4)
    const threeLocal = physicsLocalToThreeLocal(localBuffer)

    for (let i = 0; i < localBuffer.length; i += 3) {
      const forwardComp = localBuffer[i]!
      const rightComp = localBuffer[i + 1]!
      const upComp = localBuffer[i + 2]!

      // physicsLocalToThreeLocal's own mapping: [right, up, -forward] — inverted here to recover the
      // original triple from the render buffer alone.
      expect(threeLocal[i]!).toBeCloseTo(rightComp, 5)
      expect(threeLocal[i + 1]!).toBeCloseTo(upComp, 5)
      expect(threeLocal[i + 2]!).toBeCloseTo(-forwardComp, 5)
    }
  })

  it('derives the same render quaternion nativeTransformToThree/coordinates.ts both produce, for an arbitrary rotation', () => {
    const position: [number, number, number] = [1000, -250, 400]
    const arbitraryQuat = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 0.73)
    const rotation: Quat = [arbitraryQuat.x, arbitraryQuat.y, arbitraryQuat.z, arbitraryQuat.w]

    const rotMat = nativeRotationToRocketSimRotMat(rotation)
    const threeState = nativeTransformToThree({ position, rotation })
    const threeQuat = toQuaternion(threeState.orientation)

    expect(threeQuat.toArray()).toEqual(rocketSimRotMatToThreeQuaternion(rotMat).toArray())
  })
})
