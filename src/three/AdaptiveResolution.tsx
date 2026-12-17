import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdaptiveResolutionController } from './adaptiveResolutionController'
import { getPresentation } from './renderFramePacer'
import { FRAME_PRIORITIES } from './framePriorities'

interface AdaptiveResolutionProps {
  ceiling: number
  target: number
  active: boolean
  onChange: (dpr: number) => void
}

/** Mounted with a configuration key so a changed ceiling/target starts a fresh controller. */
export function AdaptiveResolution({ ceiling, target, active, onChange }: AdaptiveResolutionProps) {
  const [controller] = useState(() => new AdaptiveResolutionController(ceiling, target))
  const lastTime = useRef<number | null>(null)
  const lastSerial = useRef(0)

  useEffect(() => {
    const reset = () => {
      lastTime.current = null
      controller.resetSamples()
    }
    reset()
    document.addEventListener('visibilitychange', reset)
    return () => document.removeEventListener('visibilitychange', reset)
  }, [active, controller])

  useFrame(({ gl }) => {
    if (!active || document.hidden || gl.getContext().isContextLost()) {
      lastTime.current = null
      controller.resetSamples()
      return
    }
    const frame = getPresentation(gl)
    if (!frame || frame.presentedAt === null || frame.serial === lastSerial.current) return
    lastSerial.current = frame.serial
    const previous = lastTime.current
    lastTime.current = frame.presentedAt
    if (previous === null) return
    const next = controller.sample((frame.presentedAt - previous) / 1000)
    if (next !== undefined) onChange(next)
  }, FRAME_PRIORITIES.ADAPTIVE)

  return null
}
