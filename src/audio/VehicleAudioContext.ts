let context: AudioContext | undefined

export function getVehicleAudioContext(): AudioContext {
  if (!context || context.state === 'closed') context = new AudioContext()
  return context
}

/** Observe the shared context without creating/resuming it on non-audio scenes. */
export function peekVehicleAudioContext(): AudioContext | undefined {
  return context?.state === 'closed' ? undefined : context
}

/** Call directly from trusted browser events, without awaiting anything first. */
export function resumeVehicleAudio(): void {
  try {
    const ctx = getVehicleAudioContext()
    if (ctx.state !== 'running')
      void ctx.resume().catch(() => {
        // Autoplay may be blocked. The next trusted interaction can retry.
      })
  } catch (error) {
    console.warn('[VehicleAudio] AudioContext unavailable:', error)
  }
}
