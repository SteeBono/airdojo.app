/** Opt-in, local browser benchmark. No sampling or telemetry upload in normal play. */
export interface BenchmarkFrame {
  timestamp: number
  dpr: number
  width: number
  height: number
  drawCalls: number
  triangles: number
  geometries: number
  textures: number
  allPasses: boolean
}

export interface BenchmarkProbe {
  onPredictionWorld?: (kind: 'ball' | 'vehicle' | 'coupled', change: 1 | -1) => void
  onPredictionCpu?: (kind: 'ball' | 'vehicle' | 'coupled', ms: number) => void
  onFrame?: (frame: BenchmarkFrame) => void
  readWasmBytes?: () => number
  /** World tick samples are always available; CPU timing is explicitly opt-in. */
  onPhysics?: (sample: { timestamp: number; ticks: number; cpuMs: number | null }) => void
  profilePhysicsCpu?: boolean
  onNativeStep?: (cpuMs: number, ticks: number) => void
  onRenderCpu?: (cpuMs: number) => void
  onGpu?: (gpuMs: number) => void
  onGpuStatus?: (status: 'supported' | 'unsupported' | 'disjoint' | 'busy' | 'dropped') => void
  onCarTick?: (sample: {
    position: readonly [number, number, number]
    velocity: readonly [number, number, number]
    onGround: boolean
    throttle: number
    boost: boolean
    jump: boolean
    steer: number
  }) => void
  onBallTick?: (sample: {
    position: readonly [number, number, number]
    velocity: readonly [number, number, number]
    impacts: number
    carImpacts: number
  }) => void
}

declare global {
  interface Window {
    __AIRDOJO_BENCHMARK__?: BenchmarkProbe
  }
}

export function getBenchmarkProbe(): BenchmarkProbe | undefined {
  return typeof window === 'undefined' ? undefined : window.__AIRDOJO_BENCHMARK__
}

/** The module is already a shared singleton; read its current capacity only when requested. */
export function registerBenchmarkWasm(readBytes: () => number): void {
  const probe = getBenchmarkProbe()
  if (probe) probe.readWasmBytes = readBytes
}
