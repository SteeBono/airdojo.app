import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { prewarmArenaCollisionGeometry } from '@/physics/arenaCollision'
import { prewarmArenaRenderGeometry } from '@/three/arena/arenaGeometryCache'
import { preloadRocketSim } from '@/physics/rocketSimBridge'
import { ModelWarmup, startModelWarmup } from './ModelWarmup'
import { prepareGameplayAudio, type AudioWarmupProgress } from './audioWarmup'
import { LoadingScreen } from './LoadingScreen'
import { Link } from 'react-router-dom'

type WarmupState =
  | { phase: 'engine' }
  | { phase: 'geometry' }
  | { phase: 'audio'; progress: AudioWarmupProgress }
  | { phase: 'models' }
  | { phase: 'error'; message: string }

// Native module, geometry and decoded asset caches are document-scoped.
// A cancelled/failed preparation is eligible for retry on the next entry.
let prepared = false

export function GameplayWarmup({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WarmupState>(() => ({ phase: prepared ? 'models' : 'engine' }))

  useEffect(() => {
    if (prepared) return
    let current = true
    const audioAbort = new AbortController()
    async function start() {
      try {
        await Promise.resolve()
        if (!current) return
        setState({ phase: 'engine' })
        await preloadRocketSim()
        if (!current) return
        startModelWarmup()
        setState({ phase: 'geometry' })
        // Yield twice so the loading screen paints before the CPU-heavy geometry build.
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        )
        if (!current) return
        const geometryStarted = performance.now()
        prewarmArenaRenderGeometry()
        prewarmArenaCollisionGeometry()
        console.info(
          `[AirDojo] Arena CPU warmup: ${Math.round(performance.now() - geometryStarted)} ms`,
        )
        if (!current) return
        setState({ phase: 'audio', progress: { completed: 0, total: 0, failed: 0 } })
        // Audio is optional. Never block access to the menu indefinitely on a decoder.
        const timeout = window.setTimeout(() => audioAbort.abort(), 15_000)
        try {
          await prepareGameplayAudio((progress) => {
            if (current) setState({ phase: 'audio', progress })
          }, audioAbort.signal)
        } catch (error) {
          console.warn('[AirDojo] Audio warmup unavailable; will retry on demand.', error)
        } finally {
          window.clearTimeout(timeout)
        }
        if (current) {
          prepared = true
          setState({ phase: 'models' })
        }
      } catch (error) {
        if (current)
          setState({
            phase: 'error',
            message: error instanceof Error ? error.message : String(error),
          })
      }
    }
    void start()
    return () => {
      current = false
      audioAbort.abort()
    }
  }, [])

  if (state.phase === 'models') {
    return (
      <Suspense
        fallback={
          <LoadingScreen
            title="Preparing models"
            detail="Decoding vehicles, wheels and ball. No 3D scene is running yet."
          />
        }
      >
        <ModelWarmup>{children}</ModelWarmup>
      </Suspense>
    )
  }
  if (state.phase === 'error') {
    return (
      <LoadingScreen title="Training preparation failed" detail={state.message}>
        <div className="grid gap-3">
          <button
            type="button"
            className="rounded-lg bg-sky-400 p-3 font-semibold text-slate-950"
            onClick={() => window.location.reload()}
          >
            Retry startup
          </button>
          <Link to="/play" className="rounded-lg border border-slate-600 p-3 text-center">
            Back to Play
          </Link>
          <a href="/recovery" className="text-center text-sm text-sky-300 underline">
            Open recovery
          </a>
        </div>
      </LoadingScreen>
    )
  }
  if (state.phase === 'audio') {
    const { completed, total } = state.progress
    return (
      <LoadingScreen
        title="Preparing audio"
        detail={`Decoding gameplay effects (${completed}/${total || '…'}).`}
      />
    )
  }
  if (state.phase === 'geometry')
    return (
      <LoadingScreen
        title="Preparing arena"
        detail="Building reusable render and collision geometry."
      />
    )
  return <LoadingScreen title="Initializing engine" detail="Loading RocketSim and WebAssembly." />
}
