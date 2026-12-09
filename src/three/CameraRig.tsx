import { useEffect } from 'react'
import { useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'

export type CameraPreset = 'rear' | 'front' | 'side' | 'top' | 'perspective' | 'free-orbit'

const PRESET_POSITIONS: Record<Exclude<CameraPreset, 'free-orbit'>, [number, number, number]> = {

  rear: [0, 1.4, 8],
  front: [0, 1.4, -8],
  side: [8, 1.4, 0],
  top: [0, 9, 0.01],
  perspective: [5.5, 4, 6.5],
}

interface CameraRigProps {
  preset?: CameraPreset
}

export function CameraRig({ preset = 'rear' }: CameraRigProps) {
  const camera = useThree((state) => state.camera)

  useEffect(() => {
    if (preset === 'free-orbit') return
    const [x, y, z] = PRESET_POSITIONS[preset]
    camera.position.set(x, y, z)
    camera.up.set(0, 1, 0)
    camera.lookAt(0, 0, 0)
  }, [preset, camera])

  return preset === 'free-orbit' ? <OrbitControls makeDefault /> : null
}
