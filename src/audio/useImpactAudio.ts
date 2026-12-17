import { useEffect, useRef } from 'react'
import { ImpactAudio } from './ImpactAudio'
import { peekVehicleAudioContext } from './VehicleAudioContext'
import { whenVehicleAudioAvailable } from './AudioActivation'

/** Create playback nodes only after the shared live context is available. */
export function useImpactAudio() {
  const ref = useRef<ImpactAudio | null>(null)
  useEffect(() => {
    const unsubscribe = whenVehicleAudioAvailable(() => {
      const context = peekVehicleAudioContext()
      if (!context) return

      try {
        ref.current = new ImpactAudio(context)
      } catch (e) {
        console.warn('[ImpactAudio] Audio unavailable:', e)
      }
    })
    return () => {
      unsubscribe()
      ref.current?.dispose()
      ref.current = null
    }
  }, [])
  return ref
}
