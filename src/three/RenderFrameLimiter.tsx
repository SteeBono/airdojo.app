import { useEffect, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { BenchmarkGpuTimer } from '@/diagnostics/benchmarkGpuTimer'
import { getBenchmarkProbe } from '@/diagnostics/benchmarkProbe'
import { useSettingsStore } from '@/state/settingsStore'
import { FRAME_PRIORITIES } from './framePriorities'
import {
  beginPresentation,
  isPresentationScheduled,
  recordPresentation,
  RenderFramePacer,
} from './renderFramePacer'

/** Owns the final draw only. All simulation and input callbacks still run at RAF cadence. */
export function RenderFrameLimiter({ maximum = 0 }: { maximum?: number }) {
  const selected = useSettingsStore((state) => state.videoSettings.fpsLimit)
  const limit = maximum ? (selected ? Math.min(selected, maximum) : maximum) : selected
  const [pacer] = useState(() => new RenderFramePacer())

  const gpuTimer = useRef<BenchmarkGpuTimer | null>(null)
  const renderPhaseStart = useRef<number | null>(null)
  useEffect(
    () => () => {
      gpuTimer.current?.dispose()
      gpuTimer.current = null
      renderPhaseStart.current = null
    },
    [],
  )

  useEffect(() => {
    const reset = () => pacer.reset()
    document.addEventListener('visibilitychange', reset)
    return () => document.removeEventListener('visibilitychange', reset)
  }, [pacer])

  useFrame(({ gl }, delta) => {
    const scheduled =
      !document.hidden && !gl.getContext().isContextLost() && pacer.shouldRender(delta, limit)
    beginPresentation(gl, scheduled)
    // Reset before any optional offscreen passes, so the monitor counts the entire rendered frame.
    if (!gl.info.autoReset) gl.info.reset()
  }, FRAME_PRIORITIES.FRAME_PLAN)

  // Bracket scheduled offscreen passes and the final draw only; no GPU query during normal play.
  useFrame(
    ({ gl }) => {
      const probe = getBenchmarkProbe()
      if (!isPresentationScheduled(gl) || !probe) return
      if (probe.onGpu) {
        gpuTimer.current ??= new BenchmarkGpuTimer(gl.getContext() as WebGL2RenderingContext)
        gpuTimer.current.begin(probe)
      } else if (gpuTimer.current) {
        gpuTimer.current.dispose()
        gpuTimer.current = null
      }
      renderPhaseStart.current = probe.onRenderCpu ? performance.now() : null
    },
    (FRAME_PRIORITIES.EFFECTS + FRAME_PRIORITIES.OFFSCREEN) / 2,
  )

  useFrame(({ gl, scene, camera }) => {
    if (!isPresentationScheduled(gl)) return
    const started = performance.now()
    try {
      gl.render(scene, camera)
    } finally {
      const phaseStart = renderPhaseStart.current
      renderPhaseStart.current = null
      if (phaseStart !== null) getBenchmarkProbe()?.onRenderCpu?.(performance.now() - phaseStart)
      gpuTimer.current?.end()
    }
    recordPresentation(gl, started)
    const sample = getBenchmarkProbe()?.onFrame
    if (sample) {
      sample({
        timestamp: started,
        dpr: gl.getPixelRatio(),
        width: gl.domElement.width,
        height: gl.domElement.height,
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
        allPasses: !gl.info.autoReset,
      })
    }
  }, FRAME_PRIORITIES.RENDER)

  return null
}
