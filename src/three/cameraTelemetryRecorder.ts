/** Opt-in local recorder. No network, no sampling or allocation while idle. */
export interface CameraTelemetrySample {
  t: number
  dtSec: number
  rawDtSec: number
  mode: string
  car: readonly number[]
  velocity: readonly number[]
  ball: readonly number[] | null
  settings: object
  input: object | null
  tracking: object | null
  solverPose: object | null
  displayedPose: object | null
  camera: readonly number[]
  quaternion: readonly number[]
  verticalFov: number | null
  projectionMatrix: readonly number[]
  viewMatrix: readonly number[]
  aspect: number | null
}

const MAX_SAMPLES = 18000
let samples: CameraTelemetrySample[] = []
let startedAt = ''
let startTime = 0
let running = false
let truncated = false

export const cameraTelemetry = {
  start() {
    samples = []
    startTime = performance.now()
    startedAt = new Date().toISOString()
    truncated = false
    running = true
  },
  stop() { running = false },
  get running() { return running },
  get count() { return samples.length },
  capture(sample: Omit<CameraTelemetrySample, 't'>) {
    if (!running) return
    if (samples.length >= MAX_SAMPLES) { running = false; truncated = true; return }
    samples.push({ t: performance.now() - startTime, ...sample })
  },
  data() { return { version: 1, application: 'AirDojo', startedAt, truncated, sampleCount: samples.length, samples: [...samples] } },
  download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(this.data())], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `airdojo-camera-${startedAt.replace(/[:.]/g, '-')}.json`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
}

declare global {
  interface Window { airdojoCameraTelemetry?: typeof cameraTelemetry }
}
if (typeof window !== 'undefined') window.airdojoCameraTelemetry = cameraTelemetry
