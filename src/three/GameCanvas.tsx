import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react'
import { Canvas } from '@react-three/fiber'
import { WebGLRenderer } from 'three'
import { useSettingsStore } from '@/state/settingsStore'
import { RenderFrameLimiter } from './RenderFrameLimiter'
import { adaptiveTargetFps, resolveBaseDpr, resolveRenderDpr } from '@/state/videoSettings'
import { AdaptiveResolution } from './AdaptiveResolution'
import { readGraphicsDiagnostics, useGraphicsDiagnostics } from '@/recovery/graphicsDiagnostics'
import { createRendererWithFallback } from '@/recovery/graphicsRecovery'

type GameCanvasProps = Omit<ComponentProps<typeof Canvas>, 'gl' | 'fallback'> & {
  maxRenderFps?: number
  adaptiveActive?: boolean
  onContextLossChange?: (lost: boolean) => void
}

function subscribeDeviceDpr(onChange: () => void) {
  // Re-arm the query when moving between displays or changing browser zoom.
  if (typeof window.matchMedia !== 'function') {
    window.addEventListener('resize', onChange)
    return () => window.removeEventListener('resize', onChange)
  }
  let query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
  const changed = () => {
    query.removeEventListener('change', changed)
    query = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
    query.addEventListener('change', changed)
    onChange()
  }
  query.addEventListener('change', changed)
  window.addEventListener('resize', onChange)
  return () => {
    query.removeEventListener('change', changed)
    window.removeEventListener('resize', onChange)
  }
}

function getDeviceDpr() {
  return window.devicePixelRatio || 1
}

/** Both gameplay and vehicle previews use the same renderer recovery policy. */
export function GameCanvas({
  children,
  maxRenderFps = 0,
  dpr = [1, 2],
  adaptiveActive,
  onContextLossChange,
  ...props
}: GameCanvasProps) {
  const renderScale = useSettingsStore((state) => state.videoSettings.renderScale)
  const ultraLight = useSettingsStore((state) => state.videoSettings.ultraLight)
  const adaptive = useSettingsStore((state) => state.videoSettings.adaptiveResolution)
  const fpsLimit = useSettingsStore((state) => state.videoSettings.fpsLimit)
  const antialiasing = useSettingsStore(
    (state) => state.antialiasing && !state.videoSettings.ultraLight,
  )
  const deviceDpr = useSyncExternalStore(subscribeDeviceDpr, getDeviceDpr, () => 1)
  const configuredDpr = resolveRenderDpr(renderScale, dpr, ultraLight)
  const adaptiveEnabled = adaptive && adaptiveActive !== undefined
  const ceiling = resolveBaseDpr(configuredDpr, deviceDpr)
  const target = Math.min(adaptiveTargetFps(fpsLimit), maxRenderFps || Infinity)
  const configKey = `${adaptiveEnabled}:${ceiling}:${target}:${ultraLight}:${renderScale}`
  const [resolution, setResolution] = useState({ key: configKey, dpr: ceiling })
  // React's conditional render-time state adjustment avoids applying an obsolete DPR after
  // the user changes video settings. It does not remount Canvas or the world.
  if (resolution.key !== configKey) setResolution({ key: configKey, dpr: ceiling })
  const effectiveDpr = adaptiveEnabled
    ? resolution.key === configKey
      ? resolution.dpr
      : ceiling
    : configuredDpr
  const container = useRef<HTMLDivElement>(null)
  const [contextLost, setContextLost] = useState(false)
  const [rendererFailure, setRendererFailure] = useState<{ error: unknown } | null>(null)

  useEffect(() => {
    const element = container.current
    if (!element) return

    const onLost = (event: Event) => {
      event.preventDefault()
      setContextLost(true)
      onContextLossChange?.(true)
    }
    const onRestored = () => {
      setContextLost(false)
      onContextLossChange?.(false)
    }

    // Context events do not bubble. Capture them on the canvas container.
    element.addEventListener('webglcontextlost', onLost, true)
    element.addEventListener('webglcontextrestored', onRestored, true)

    return () => {
      element.removeEventListener('webglcontextlost', onLost, true)
      element.removeEventListener('webglcontextrestored', onRestored, true)
    }
  }, [onContextLossChange])

  if (rendererFailure) throw rendererFailure.error

  return (
    <div ref={container} className="relative h-full w-full">
      <Canvas
        {...props}
        dpr={effectiveDpr}
        gl={(defaults) => {
          const canvas = defaults.canvas as HTMLCanvasElement | OffscreenCanvas
          const events: EventTarget = canvas
          const messages: string[] = []
          const onCreationError = (event: Event) => {
            const message = (event as WebGLContextEvent).statusMessage
            if (message) messages.push(message)
          }

          events.addEventListener('webglcontextcreationerror', onCreationError)
          try {
            // Acquire the actual canvas context first. A failed WebGLRenderer constructor
            // would otherwise leave renderer listeners attached during the retry.
            const context = createRendererWithFallback(
              (antialias) => {
                const gl = canvas.getContext('webgl2', {
                  alpha: defaults.alpha ?? true,
                  depth: defaults.depth ?? true,
                  stencil: defaults.stencil ?? false,
                  antialias,
                  premultipliedAlpha: defaults.premultipliedAlpha ?? true,
                  preserveDrawingBuffer: defaults.preserveDrawingBuffer ?? false,
                  powerPreference: defaults.powerPreference ?? 'high-performance',
                  failIfMajorPerformanceCaveat: defaults.failIfMajorPerformanceCaveat ?? false,
                }) as WebGL2RenderingContext | null
                if (!gl) throw new Error('Error creating WebGL context')
                return gl
              },
              antialiasing,
              () => messages.join('\n'),
            )
            const renderer = new WebGLRenderer({
              ...defaults,
              context,
              antialias: context.getContextAttributes()?.antialias ?? false,
            })
            useGraphicsDiagnostics.getState().setDiagnostics(readGraphicsDiagnostics(context))
            return renderer
          } catch (error) {
            // Canvas configuration can be asynchronous. Surface failures in React as well.
            useGraphicsDiagnostics
              .getState()
              .setDiagnostics({ status: 'unavailable', renderer: '' })
            setRendererFailure({ error })
            throw error
          } finally {
            events.removeEventListener('webglcontextcreationerror', onCreationError)
          }
        }}
        fallback={
          <div className="grid h-full place-items-center bg-slate-950 p-4 text-white">
            <a className="underline" href="/recovery">
              Graphics unavailable. Open recovery.
            </a>
          </div>
        }
      >
        <RenderFrameLimiter maximum={maxRenderFps} />
        {adaptiveEnabled && (
          <AdaptiveResolution
            key={configKey}
            ceiling={ceiling}
            target={target}
            active={adaptiveActive === true}
            onChange={(next) => setResolution({ key: configKey, dpr: next })}
          />
        )}
        {children}
      </Canvas>
      {contextLost && (
        <div
          role="alert"
          data-gameplay-blocked
          className="absolute inset-0 z-50 grid place-items-center bg-slate-950/95 p-4 text-center text-white"
        >
          <div className="max-w-sm space-y-3">
            <h2 className="text-xl font-semibold">Graphics context lost</h2>
            <p className="text-sm text-slate-300">
              The browser interrupted the 3D renderer. If it does not recover, restart AirDojo.
            </p>
            <a
              className="inline-block rounded-lg bg-white px-4 py-2 font-semibold text-slate-950"
              href="/recovery"
            >
              Open recovery
            </a>
          </div>
        </div>
      )}
    </div>
  )
}
