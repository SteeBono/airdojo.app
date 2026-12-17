import { resolveAssetUrl } from '@/assets/assetResolver'
import { useEffect, useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { Box3, Mesh, Vector3 } from 'three'
import { createOwnedGltfScene } from './ownedGltfScene'

interface BallModelGltfProps {
  radius: number
}

export const BALL_MODEL_URL = '/models/ball/scene.glb'

export function BallModelGltf({ radius }: BallModelGltfProps) {
  const { scene } = useGLTF(resolveAssetUrl(BALL_MODEL_URL))

  const { instance, resources, center, diameter } = useMemo(() => {
    const { instance, resources } = createOwnedGltfScene(scene)

    instance.traverse((object) => {
      if (!(object instanceof Mesh)) return

      object.castShadow = true
      object.receiveShadow = true
    })

    const box = new Box3().setFromObject(instance, true)
    const center = box.getCenter(new Vector3())
    const size = box.getSize(new Vector3())

    return {
      instance,
      resources,
      center,
      diameter: Math.max(size.x, size.y, size.z),
    }
  }, [scene])

  // R3F does not dispose resources inside a primitive; this instance owns its copies.
  useEffect(() => () => resources.dispose(), [resources])

  if (diameter <= 0) return null

  const scale = (radius * 2) / diameter

  return (
    <group scale={scale}>
      <group position={[-center.x, -center.y, -center.z]}>
        <primitive object={instance} dispose={null} />
      </group>
    </group>
  )
}
