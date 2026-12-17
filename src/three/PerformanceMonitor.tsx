import { useEffect, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector2 } from 'three'
import { FRAME_PRIORITIES } from './framePriorities'
import { getPresentation } from './renderFramePacer'
import { useSettingsStore } from '@/state/settingsStore'

/**
 * Ring-buffer capacity for the rolling frame-time window. Sized generously
 * for this app's 60-144Hz target range (~8s at 225fps, ~10s at 180fps);
 * at lower frame rates the window simply spans more wall-clock time.
 */
const WINDOW_CAPACITY = 1800
const PUBLISH_INTERVAL_SEC = 1

export interface PerformanceStats {
  fps: number
  frameTime: number
  lowFps: number
  p95FrameTime: number
  p99FrameTime: number
  maxFrameTime: number
  effectiveDpr: number
  drawingBufferWidth: number
  drawingBufferHeight: number

  drawCalls: number
  triangles: number
  /**
   * Main-scene-only counters, isolated only when no other offscreen pass is
   * active for the current settings. `null` otherwise — see
   * `mainSceneUnavailableReason`.
   */
  mainSceneDrawCalls: number | null
  mainSceneTriangles: number | null
  mainSceneUnavailableReason: string | null
  geometries: number
  textures: number
  /** Number of valid frame-time samples the current window's stats are based on. */
  sampleCount: number
}

interface PerformanceMonitorProps {
  onUpdate: (stats: PerformanceStats) => void
  /**
   * Skip sample collection while true (e.g. gameplay paused). Keeps the
   * reported numbers representative of actual rendering instead of being
   * diluted by idle frames.
   */
  paused?: boolean
  /**
   * Changing this value clears the rolling window immediately (e.g. after a
   * graphics-quality or vehicle-model change) instead of waiting for stale
   * pre-change samples to age out of the window on their own.
   */
  resetKey?: string | number
}

export function PerformanceMonitor({
  onUpdate,
  paused = false,
  resetKey,
}: PerformanceMonitorProps) {
  const gl = useThree((state) => state.gl)
  const dpr = useThree((state) => state.viewport.dpr)
  const environmentQuality = useSettingsStore((s) => s.environmentQuality)

  const ultraLight = useSettingsStore((s) => s.videoSettings.ultraLight)
  const adaptive = useSettingsStore((s) => s.videoSettings.adaptiveResolution)
  const fpsLimit = useSettingsStore((s) => s.videoSettings.fpsLimit)
  const renderScale = useSettingsStore((s) => s.videoSettings.renderScale)
  const lastPresentationRef = useRef<number | null>(null)
  const lastSerialRef = useRef(0)

  const [frameTimes] = useState(() => new Float32Array(WINDOW_CAPACITY))
  const [sortScratch] = useState(() => new Float32Array(WINDOW_CAPACITY))
  const writeIndexRef = useRef(0)
  const filledCountRef = useRef(0)
  const publishElapsedRef = useRef(0)
  const [drawingBuffer] = useState(() => new Vector2())

  const lastFrameDrawCallsRef = useRef(0)
  const lastFrameTrianglesRef = useRef(0)

  // Disables renderer.info's per-render() auto-reset so RenderFrameLimiter
  // resets counters before each frame and this monitor can capture a complete frame total across main scene +
  // any offscreen passes, instead of only whichever render() call happened
  // to run last. Public, intended API for custom stats aggregation — does
  // not change what gets rendered. Restored on unmount so no global side effect outlives it.
  useEffect(() => {
    const previousAutoReset = gl.info.autoReset
    gl.info.autoReset = false
    return () => {
      gl.info.autoReset = previousAutoReset
    }
  }, [gl])

  useEffect(() => {
    writeIndexRef.current = 0
    filledCountRef.current = 0
    publishElapsedRef.current = 0
    lastPresentationRef.current = null
    lastSerialRef.current = getPresentation(gl)?.serial ?? 0
  }, [gl, resetKey, paused, fpsLimit, renderScale, ultraLight, adaptive, dpr])

  useEffect(() => {
    const clear = () => {
      lastPresentationRef.current = null
      writeIndexRef.current = 0
      filledCountRef.current = 0
      publishElapsedRef.current = 0
    }
    document.addEventListener('visibilitychange', clear)
    return () => document.removeEventListener('visibilitychange', clear)
  }, [])

  useFrame(() => {
    const frame = getPresentation(gl)
    if (!frame || frame.presentedAt === null || frame.serial === lastSerialRef.current) return
    lastSerialRef.current = frame.serial

    if (paused || document.hidden) {
      lastPresentationRef.current = null
      return
    }

    const previous = lastPresentationRef.current
    lastPresentationRef.current = frame.presentedAt
    if (previous === null) return
    const frameTimeMs = frame.presentedAt - previous
    if (frameTimeMs <= 0 || !Number.isFinite(frameTimeMs)) return

    frameTimes[writeIndexRef.current] = frameTimeMs
    writeIndexRef.current = (writeIndexRef.current + 1) % WINDOW_CAPACITY
    filledCountRef.current = Math.min(filledCountRef.current + 1, WINDOW_CAPACITY)
    publishElapsedRef.current += frameTimeMs / 1000
    lastFrameDrawCallsRef.current = gl.info.render.calls
    lastFrameTrianglesRef.current = gl.info.render.triangles

    if (publishElapsedRef.current < PUBLISH_INTERVAL_SEC) return

    publishElapsedRef.current = 0

    const count = filledCountRef.current
    if (count === 0) return

    const scratch = sortScratch
    const samples = frameTimes

    for (let i = 0; i < count; i++) {
      const idx = (writeIndexRef.current - count + i + WINDOW_CAPACITY) % WINDOW_CAPACITY
      scratch[i] = samples[idx]!
    }

    const view = scratch.subarray(0, count)
    view.sort()

    let sum = 0
    for (let i = 0; i < count; i++) sum += view[i]!
    const avgFrameTime = sum / count

    const slowCount = Math.max(1, Math.ceil(count * 0.01))
    let slowSum = 0
    for (let i = count - slowCount; i < count; i++) slowSum += view[i]!
    const averageSlowFrame = slowSum / slowCount

    const p95Index = Math.min(count - 1, Math.floor(count * 0.95))
    const p99Index = Math.min(count - 1, Math.floor(count * 0.99))

    gl.getDrawingBufferSize(drawingBuffer)

    const drawCalls = lastFrameDrawCallsRef.current
    const triangles = lastFrameTrianglesRef.current

    // ReflectiveFloor's mirror pass runs an extra renderer.render() call
    // whenever `environmentQuality !== 'minimal'`, and Enhanced additionally
    // runs VehicleShadow's silhouette capture — both merge into `drawCalls`/
    // `triangles` above, but can't be subtracted back out without
    // instrumenting each pass individually, so main-scene-only counts are
    // only reported in Minimal or Ultra-light, when neither capture exists.
    const mainSceneAvailable = ultraLight || environmentQuality === 'minimal'

    onUpdate({
      fps: Math.round(1000 / avgFrameTime),
      frameTime: avgFrameTime,
      lowFps: Math.round(1000 / averageSlowFrame),
      p95FrameTime: view[p95Index]!,
      p99FrameTime: view[p99Index]!,
      maxFrameTime: view[count - 1]!,
      effectiveDpr: gl.getPixelRatio(),
      drawingBufferWidth: drawingBuffer.x,
      drawingBufferHeight: drawingBuffer.y,
      drawCalls,
      triangles,
      mainSceneDrawCalls: mainSceneAvailable ? drawCalls : null,
      mainSceneTriangles: mainSceneAvailable ? triangles : null,
      mainSceneUnavailableReason: mainSceneAvailable
        ? null
        : "ReflectiveFloor's mirror pass (Standard/Enhanced) and VehicleShadow's silhouette capture (Enhanced) run as additional renderer.render() calls within the same frame; main-scene-only counts can't be isolated from them without per-pass instrumentation.",
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      sampleCount: count,
    })
  }, FRAME_PRIORITIES.STATS)

  return null
}
