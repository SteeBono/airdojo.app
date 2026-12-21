import { useLayoutEffect, useRef } from 'react'
import { getBenchmarkProbe } from '@/diagnostics/benchmarkProbe'
import { UU_TO_SCENE } from '@/physics/coordinates'

type PredictionKind = 'ball' | 'vehicle' | 'coupled'

/** One native arena for the mounted predictor. Skip transient StrictMode mounts. */
export function usePrediction<T extends { dispose(): void }>(
  kind: PredictionKind,
  create: () => Promise<T>,
  onUnavailable: () => void,
  onReady?: (predictor: T) => void,
) {
  const ref = useRef<T | null>(null)
  useLayoutEffect(() => {
    let cancelled = false
    const release = () => {
      if (!ref.current) return
      ref.current.dispose()
      ref.current = null
      getBenchmarkProbe()?.onPredictionWorld?.(kind, -1)
    }
    const start = async () => {
      await Promise.resolve()
      if (cancelled) return
      try {
        const predictor = await create()
        if (cancelled) {
          predictor.dispose()
          return
        }
        ref.current = predictor
        getBenchmarkProbe()?.onPredictionWorld?.(kind, 1)
        onReady?.(predictor)
      } catch (error) {
        release()
        if (!cancelled) {
          console.warn('Prediction unavailable', kind, error)
          onUnavailable()
        }
      }
    }
    void start()
    return () => {
      cancelled = true
      release()
    }
  }, [kind, create, onReady, onUnavailable])
  return ref
}

export function makePathBuffers(points: number) {
  return { native: new Float32Array(points * 3), scene: new Float32Array(points * 3) }
}

/** Convert the full path or the post-contact segment without allocating per point. */
export function updatePath({ native, scene }: ReturnType<typeof makePathBuffers>, start = 0) {
  let moving = false
  for (let i = start * 3; i < native.length; i += 3) {
    const x = native[i]!,
      y = native[i + 1]!,
      z = native[i + 2]!
    scene[i] = x * UU_TO_SCENE
    scene[i + 1] = z * UU_TO_SCENE
    scene[i + 2] = -y * UU_TO_SCENE
    if (!moving) {
      const dx = x - native[0]!,
        dy = y - native[1]!,
        dz = z - native[2]!
      moving = dx * dx + dy * dy + dz * dz > 100
    }
  }
  return moving ? native.length / 3 : 0
}
