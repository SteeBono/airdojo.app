import { useFrame } from '@react-three/fiber'
import type { RefObject } from 'react'
import type { Group } from 'three'
import type { GoalHistory } from '@/physics/goalReplay'
import { FRAME_PRIORITIES } from '../framePriorities'

/** Capture the final player view after ChaseCamera, including Ball Cam and manual look. */
export function usePlayerCameraRecording(
  history: GoalHistory,
  vehicleRef: RefObject<Group | null>,
  enabled: boolean,
) {
  useFrame(({ camera }) => {
    const car = vehicleRef.current
    if (enabled && car) history.captureView(camera, car)
  }, FRAME_PRIORITIES.CAMERA + 0.05)
}
