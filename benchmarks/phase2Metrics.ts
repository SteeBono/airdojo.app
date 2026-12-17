export function summarizeDurations(values: number[]) {
  const sorted = values
    .filter((value) => Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b)
  if (!sorted.length) return null
  const total = sorted.reduce((sum, value) => sum + value, 0)
  const percentile = (fraction: number) => sorted[Math.ceil(sorted.length * fraction) - 1]!
  return {
    count: sorted.length,
    totalMs: total,
    meanMs: total / sorted.length,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    maxMs: sorted.at(-1)!,
  }
}

type MemoryPoint = { cycle: number; jsHeapBytes: number | null; garbageCollected: boolean }

/** Compare only post-GC values. Slopes describe observations, not a leak detector. */
export function summarizeMemory(points: MemoryPoint[]) {
  const valid = points.filter(
    (p): p is MemoryPoint & { jsHeapBytes: number } =>
      p.garbageCollected && p.jsHeapBytes !== null && Number.isFinite(p.jsHeapBytes),
  )
  if (valid.length < 2) return null
  const first = valid[0]!,
    last = valid.at(-1)!
  function slope(samples: typeof valid) {
    const n = samples.length
    const xMean = samples.reduce((sum, p) => sum + p.cycle, 0) / n
    const yMean = samples.reduce((sum, p) => sum + p.jsHeapBytes, 0) / n
    const variance = samples.reduce((sum, p) => sum + (p.cycle - xMean) ** 2, 0)
    return variance
      ? samples.reduce((sum, p) => sum + (p.cycle - xMean) * (p.jsHeapBytes - yMean), 0) / variance
      : null
  }
  const tail = valid.slice(-Math.max(2, Math.ceil(valid.length / 2)))
  return {
    validSamples: valid.length,
    baselineBytes: first.jsHeapBytes,
    finalBytes: last.jsHeapBytes,
    deltaBytes: last.jsHeapBytes - first.jsHeapBytes,
    peakBytes: Math.max(...valid.map((p) => p.jsHeapBytes)),
    slopeBytesPerCycle: slope(valid),
    tailSlopeBytesPerCycle: slope(tail),
    tailFromCycle: tail[0]!.cycle,
    tailDeltaBytes: tail.at(-1)!.jsHeapBytes - tail[0]!.jsHeapBytes,
  }
}
