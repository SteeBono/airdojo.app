import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Quaternion, Vector3 } from 'three'
import { peekVehicleAudioContext } from '@/audio/VehicleAudioContext'
import { spatialListenerOwnership } from '@/audio/SpatialListenerOwnership'
import { updateListenerPose } from '@/audio/SpatialListenerPose'
import { FRAME_PRIORITIES } from './framePriorities'

export function SpatialAudioListener() {
  const owner = useRef<ReturnType<typeof spatialListenerOwnership.acquire> | null>(null)
  const scratch = useRef({
    position: new Vector3(),
    rotation: new Quaternion(),
    forward: new Vector3(),
    up: new Vector3(),
  })
  useEffect(() => {
    const lease = spatialListenerOwnership.acquire()
    owner.current = lease
    return () => {
      lease.release()
      owner.current = null
    }
  }, [])

  useFrame(({ camera }) => {
    if (!owner.current?.isActive()) return
    const ctx = peekVehicleAudioContext()
    if (!ctx || ctx.state !== 'running') return
    const { position, rotation, forward, up } = scratch.current
    camera.getWorldPosition(position)
    camera.getWorldQuaternion(rotation)
    forward.set(0, 0, -1).applyQuaternion(rotation)
    up.set(0, 1, 0).applyQuaternion(rotation)
    updateListenerPose(ctx, position, forward, up)
  }, FRAME_PRIORITIES.AUDIO_LISTENER)
  return null
}
