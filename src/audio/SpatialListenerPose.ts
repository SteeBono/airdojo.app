import type { AudioPosition } from './SpatialAudioEmitter'

const positions = new WeakMap<AudioContext, AudioPosition>()
const origin: AudioPosition = { x: 0, y: 0, z: 0 }

export function getListenerPosition(ctx: AudioContext): AudioPosition {
  return positions.get(ctx) ?? origin
}

/** Camera coordinates use the same right-handed axes as Web Audio. */
export function updateListenerPose(
  ctx: AudioContext,
  position: AudioPosition,
  forward: AudioPosition,
  up: AudioPosition,
) {
  const { listener, currentTime: now } = ctx
  if (
    ![position.x, position.y, position.z, forward.x, forward.y, forward.z, up.x, up.y, up.z].every(
      Number.isFinite,
    )
  )
    return
  positions.set(ctx, { ...position })
  // Use modern AudioParams when available, with legacy Safari fallback.
  if (listener.positionX && listener.forwardX && listener.upX) {
    listener.positionX.setValueAtTime(position.x, now)
    listener.positionY.setValueAtTime(position.y, now)
    listener.positionZ.setValueAtTime(position.z, now)
    listener.forwardX.setValueAtTime(forward.x, now)
    listener.forwardY.setValueAtTime(forward.y, now)
    listener.forwardZ.setValueAtTime(forward.z, now)
    listener.upX.setValueAtTime(up.x, now)
    listener.upY.setValueAtTime(up.y, now)
    listener.upZ.setValueAtTime(up.z, now)
  } else {
    listener.setPosition(position.x, position.y, position.z)
    listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z)
  }
}
