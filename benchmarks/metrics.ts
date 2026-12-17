import type { BenchmarkFrame } from '../src/diagnostics/benchmarkProbe'

function percentile(sorted: number[], fraction: number): number {
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)]!
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

/** Sample intervals between actual draws, not RAF callbacks or GPU execution time. */
export function summarizeFrames(frames: BenchmarkFrame[]) {
  if (frames.length < 2) throw new Error('At least two rendered frames are required')
  const times = frames.slice(1).map((frame, i) => frame.timestamp - frames[i]!.timestamp)
  if (times.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Error('Frame timestamps must be strictly increasing and finite')
  }
  const sorted = [...times].sort((a, b) => a - b)
  const slowCount = Math.max(1, Math.ceil(sorted.length * 0.01))
  const average = mean(times)
  const dp = frames.map((frame) => frame.dpr)
  const last = frames.at(-1)!
  return {
    frameCount: frames.length,
    durationMs: frames.at(-1)!.timestamp - frames[0]!.timestamp,
    averageFps: 1000 / average,
    minInstantaneousFps: 1000 / sorted.at(-1)!,
    onePercentLowFps: 1000 / mean(sorted.slice(-slowCount)),
    meanFrameMs: average,
    p95FrameMs: percentile(sorted, 0.95),
    p99FrameMs: percentile(sorted, 0.99),
    maxFrameMs: sorted.at(-1)!,
    meanDrawCalls: mean(frames.map((frame) => frame.drawCalls)),
    meanTriangles: mean(frames.map((frame) => frame.triangles)),
    peakGeometries: Math.max(...frames.map((frame) => frame.geometries)),
    peakTextures: Math.max(...frames.map((frame) => frame.textures)),
    dpr: { min: Math.min(...dp), max: Math.max(...dp), final: last.dpr },
    finalBuffer: { width: last.width, height: last.height },
    counterScope: frames.every((frame) => frame.allPasses) ? 'all-passes' : 'last-render',
  }
}
