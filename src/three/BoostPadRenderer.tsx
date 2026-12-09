import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Matrix4, type InstancedMesh } from 'three'
import { STANDARD_BOOST_PADS, isBoostPadActiveInMask } from '@/physics/engine'
import { UU_TO_SCENE } from '@/physics/coordinates'
import type { PhysicsWorldHandle } from '@/vehicle/PhysicsWorld'
import { FRAME_PRIORITIES } from './framePriorities'

function buildPadGroup(isBig: boolean) {
  return STANDARD_BOOST_PADS.flatMap((pad, id) =>
    pad.isBig === isBig
      ? [
          {
            id,
            x: pad.position[0] * UU_TO_SCENE,
            z: -pad.position[1] * UU_TO_SCENE,
          },
        ]
      : [],
  )
}

const GROUPS = [buildPadGroup(false), buildPadGroup(true)] as const

function glowTransform(matrix: Matrix4, isBig: boolean, x: number, z: number) {
  if (isBig) matrix.identity()
  else matrix.makeRotationX(-Math.PI / 2)
  return matrix.setPosition(x, isBig ? 0.85 : 0.075, z)
}

function PadBatch({ world, isBig }: { world: PhysicsWorldHandle; isBig: boolean }) {
  const base = useRef<InstancedMesh>(null)
  const glow = useRef<InstancedMesh>(null)
  // Visual footprint is independent of the larger native pickup volume.
  const radius = (isBig ? 110 : 65) * UU_TO_SCENE
  const pads = GROUPS[isBig ? 1 : 0]
  const matrix = useMemo(() => new Matrix4(), [])
  const previous = useRef<[number, number] | null>(null)

  useLayoutEffect(() => {
    if (!base.current || !glow.current) return
    glow.current.count = pads.length
    pads.forEach((pad, i) => {
      base.current!.setMatrixAt(i, matrix.makeTranslation(pad.x, 0.035, pad.z))
      glow.current!.setMatrixAt(i, glowTransform(matrix, isBig, pad.x, pad.z))
    })
    base.current.instanceMatrix.needsUpdate = true
    glow.current.instanceMatrix.needsUpdate = true
    base.current.computeBoundingSphere()
    // Full layout bounds remain valid when the active instance list is compacted.
    glow.current.computeBoundingSphere()
    previous.current = null
  }, [pads, matrix, isBig, world.generation])
  useFrame(() => {
    const mesh = glow.current
    const engine = world.getEngine()?.boostPads
    if (!mesh || !engine) return
    const low = engine.activeMask(0)
    const high = engine.activeMask(32)
    if (previous.current?.[0] === low && previous.current?.[1] === high) return
    let activeCount = 0
    for (const pad of pads) {
      if (!isBoostPadActiveInMask(pad.id < 32 ? low : high, pad.id)) continue
      mesh.setMatrixAt(activeCount++, glowTransform(matrix, isBig, pad.x, pad.z))
    }
    mesh.count = activeCount
    mesh.instanceMatrix.needsUpdate = true
    previous.current = [low, high]
  }, FRAME_PRIORITIES.EFFECTS)
  return (
    <>
      <instancedMesh ref={base} args={[undefined, undefined, pads.length]}>
        <cylinderGeometry args={[radius, radius, 0.055, 24]} />
        <meshStandardMaterial color="#504942" metalness={0.45} roughness={0.65} />
      </instancedMesh>
      <instancedMesh ref={glow} args={[undefined, undefined, pads.length]}>
        {isBig ? (
          <sphereGeometry args={[radius * 0.33, 16, 10]} />
        ) : (
          <ringGeometry args={[radius * 0.55, radius * 0.87, 24]} />
        )}
        <meshBasicMaterial color="#ffb52e" toneMapped={false} />
      </instancedMesh>
    </>
  )
}

/** Four instanced meshes total, independent of the number of registered pads. */
export function BoostPadRenderer({ world }: { world: PhysicsWorldHandle }) {
  return (
    <>
      <PadBatch world={world} isBig={false} />
      <PadBatch world={world} isBig />
    </>
  )
}
