import { useMemo } from 'react'
import { useGLTF } from '@react-three/drei'
import { Box3, Mesh, Vector3 } from 'three'

interface BallModelGltfProps {
  radius: number
}

const BALL_MODEL_URL = '/models/ball/scene.glb'

export function BallModelGltf({ radius }: BallModelGltfProps) {
  const { scene } = useGLTF(BALL_MODEL_URL)

  const { instance, center, diameter } = useMemo(() => {
    const instance = scene.clone(true)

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
      center,
      diameter: Math.max(size.x, size.y, size.z),
    }
  }, [scene])

  if (diameter <= 0) return null

  const scale = (radius * 2) / diameter

  return (
    <group scale={scale}>
      <group position={[-center.x, -center.y, -center.z]}>
        <primitive object={instance} />
      </group>
    </group>
  )
}

useGLTF.preload(BALL_MODEL_URL)