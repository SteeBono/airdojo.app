import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector2 } from 'three'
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
  const { gl } = useThree()
  const environmentQuality = useSettingsStore((s) => s.environmentQuality)

  const frameTimesRef = useRef<Float32Array>(new Float32Array(WINDOW_CAPACITY))
  const sortScratchRef = useRef<Float32Array>(new Float32Array(WINDOW_CAPACITY))
  const writeIndexRef = useRef(0)
  const filledCountRef = useRef(0)
  const publishElapsedRef = useRef(0)
  const drawingBufferRef = useRef(new Vector2())

  const lastFrameDrawCallsRef = useRef(0)
  const lastFrameTrianglesRef = useRef(0)

  // Disables renderer.info's per-render() auto-reset so our own per-frame
  // reset (below) can capture a complete frame total across main scene +
  // any offscreen passes, instead of only whichever render() call happened
  // to run last. Public, intended API for custom stats aggregation — does
  // not change what gets rendered or hand render ownership to this
  // component. Restored on unmount so no global side effect outlives it.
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
  }, [resetKey])

  useFrame((_, delta) => {
    const frameTimeMs = delta * 1000
    const excluded = paused || document.hidden

    if (!excluded) {
      frameTimesRef.current[writeIndexRef.current] = frameTimeMs
      writeIndexRef.current = (writeIndexRef.current + 1) % WINDOW_CAPACITY
      filledCountRef.current = Math.min(filledCountRef.current + 1, WINDOW_CAPACITY)
      publishElapsedRef.current += delta
    }

    lastFrameDrawCallsRef.current = gl.info.render.calls
    lastFrameTrianglesRef.current = gl.info.render.triangles
    gl.info.reset()

    if (excluded) return
    if (publishElapsedRef.current < PUBLISH_INTERVAL_SEC) return

    publishElapsedRef.current = 0

    const count = filledCountRef.current
    if (count === 0) return

    const scratch = sortScratchRef.current
    const samples = frameTimesRef.current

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

    gl.getDrawingBufferSize(drawingBufferRef.current)

    const drawCalls = lastFrameDrawCallsRef.current
    const triangles = lastFrameTrianglesRef.current

    // ReflectiveFloor's mirror pass runs an extra renderer.render() call
    // whenever `environmentQuality !== 'minimal'`, and Enhanced additionally
    // runs VehicleShadow's silhouette capture — both merge into `drawCalls`/
    // `triangles` above, but can't be subtracted back out without
    // instrumenting each pass individually, so main-scene-only counts are
    // only reported when Minimal guarantees no such pass exists this frame.
    const mainSceneAvailable = environmentQuality === 'minimal'

    onUpdate({
      fps: Math.round(1000 / avgFrameTime),
      frameTime: avgFrameTime,
      lowFps: Math.round(1000 / averageSlowFrame),
      p95FrameTime: view[p95Index]!,
      p99FrameTime: view[p99Index]!,
      maxFrameTime: view[count - 1]!,
      effectiveDpr: gl.getPixelRatio(),
      drawingBufferWidth: drawingBufferRef.current.x,
      drawingBufferHeight: drawingBufferRef.current.y,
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
  })

  return null
}
