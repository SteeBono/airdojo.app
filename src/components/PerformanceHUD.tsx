import type { PerformanceStats } from '@/three/PerformanceMonitor'

interface PerformanceHUDProps {
  stats: PerformanceStats | null
  className?: string
}

export function PerformanceHUD({
  stats,
  className = 'absolute left-4 top-4 z-30',
}: PerformanceHUDProps) {
  if (!stats) return null

  const color =
    stats.fps >= 60
      ? 'text-green-400'
      : stats.fps >= 30
        ? 'text-yellow-400'
        : 'text-red-400'

  return (
    <div
      className={`pointer-events-none rounded-lg border border-white/10 bg-black/60 px-3 py-2 font-mono-sm ${className}`}
    >
      <div className={`text-lg font-bold tabular-nums ${color}`}>
        {stats.fps} FPS
      </div>

      <div className="text-xs tabular-nums text-white/70">
        {stats.frameTime.toFixed(1)} ms
      </div>

      <div className="text-xs tabular-nums text-white/70">
        1% low: {stats.lowFps} FPS
      </div>

      <div className="text-xs tabular-nums text-white/50">
        P95: {stats.p95FrameTime.toFixed(1)} ms · P99: {stats.p99FrameTime.toFixed(1)} ms
      </div>

      <div className="text-xs tabular-nums text-white/50">
        Max: {stats.maxFrameTime.toFixed(1)} ms
      </div>

      <div className="mt-2 border-t border-white/10 pt-2 text-xs text-white/70">
        <div>
          Draw calls: {stats.drawCalls}
          {stats.mainSceneDrawCalls !== null && ` (main: ${stats.mainSceneDrawCalls})`}
        </div>

        <div>
          Triangles: {stats.triangles.toLocaleString()}
          {stats.mainSceneTriangles !== null &&
            ` (main: ${stats.mainSceneTriangles.toLocaleString()})`}
        </div>

        <div>Geometries: {stats.geometries}</div>
        <div>Textures: {stats.textures}</div>

        <div>
          DPR: {stats.effectiveDpr.toFixed(2)} · {stats.drawingBufferWidth}×
          {stats.drawingBufferHeight}
        </div>
      </div>
    </div>
  )
}