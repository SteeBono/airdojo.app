import { useFrame, useThree } from '@react-three/fiber'
import { Vector3 } from 'three'
import { getAirRollCameraPose } from './airRollCameraPose'

export function AirRollCamera() {
  const camera = useThree((state) => state.camera)

  useFrame(() => {
    const pose = getAirRollCameraPose()
    camera.position.set(...pose.position)
    camera.up.set(0, 1, 0)
    camera.lookAt(new Vector3(...pose.lookAt))
  })

  return null
}
