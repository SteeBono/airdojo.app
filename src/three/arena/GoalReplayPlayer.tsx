import { useFrame } from '@react-three/fiber'
import { useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { GoalClip } from '@/physics/goalReplay'
import { GoalExplosion } from './GoalExplosion'
import { FRAME_PRIORITIES } from '../framePriorities'

interface Props {
  clip: GoalClip
  vehicleRef: RefObject<Group | null>
  ballRef: RefObject<Group | null>
  paused: boolean
  onFinish: () => void
  onProgress: (progress: number) => void
}

// Apply the recorded poses after world synchronization and before shadows and effects.
// Restore the view relative to the interpolated car, before the explosion faces the camera.
export function GoalReplayPlayer({
  clip,
  vehicleRef,
  ballRef,
  paused,
  onFinish,
  onProgress,
}: Props) {
  const elapsed = useRef(0)
  const finished = useRef(false)
  useFrame(
    ({ camera, gl }, delta) => {
      const vehicle = vehicleRef.current
      const ball = ballRef.current
      if (!vehicle || !ball || gl.getContext().isContextLost()) return
      if (!paused && !finished.current) elapsed.current += Math.min(delta, 0.2)
      const end = clip.seconds + clip.followSeconds
      const time = Math.min(end, elapsed.current)
      clip.history.sample(time, vehicle, ball, camera)
      onProgress(end ? time / end : 1)

      if (
        !paused &&
        !finished.current &&
        elapsed.current >= Math.max(end + 0.25, clip.seconds + 0.9)
      ) {
        finished.current = true
        onFinish()
      }
    },
    (FRAME_PRIORITIES.PHYSICS + FRAME_PRIORITIES.VEHICLE) / 2,
  )
  return <GoalExplosion clip={clip} ballRef={ballRef} replayTime={elapsed} />
}
