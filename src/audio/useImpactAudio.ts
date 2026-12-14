import { useEffect, useRef } from 'react'
import { ImpactAudio } from './ImpactAudio'
import { getVehicleAudioContext } from './VehicleAudioContext'
/** Preload through the shared context, without resuming it or bypassing autoplay. */
export function useImpactAudio() {
  const ref = useRef<ImpactAudio | null>(null)
  useEffect(() => {
    try {
      ref.current = new ImpactAudio(getVehicleAudioContext())
    } catch (e) {
      console.warn('[ImpactAudio] Audio unavailable:', e)
    }
    return () => {
      ref.current?.dispose()
      ref.current = null
    }
  }, [])
  return ref
}
