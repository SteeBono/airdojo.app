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
  /** Additional diagnostics; earlier fields are retained for offline replay. */
  lab?: {
    uuToScene: number
    carQuaternion: readonly number[]
    ballQuaternion: readonly number[] | null
    carPose: object
    ballPose: object | null
    carTracking: object
    transition: object | null
    state: object
    controls: object
    viewport: {
      width: number
      height: number
      dpr: number
    }
  }
}

const MAX_SAMPLES = 18000
let samples: CameraTelemetrySample[] = []
let markers: { t: number; label: string }[] = []
let label = ''
let startedAt = ''
let startTime = 0
let running = false
let truncated = false

export const cameraTelemetry = {
  start(name = 'camera') {
    samples = []
    markers = []
    label = name
    startTime = performance.now()
    startedAt = new Date().toISOString()
    truncated = false
    running = true
    this.mark('RECORDING_START')
  },
  mark(label: string) {
    if (running && markers.length < 2000) markers.push({ t: performance.now() - startTime, label })
  },
  stop() {
    if (running) this.mark('RECORDING_STOP')
    running = false
  },
  get running() {
    return running
  },
  get count() {
    return samples.length
  },
  capture(sample: Omit<CameraTelemetrySample, 't'>) {
    if (!running) return
    if (samples.length >= MAX_SAMPLES) {
      this.mark('SAMPLE_LIMIT')
      running = false
      truncated = true
      return
    }
    samples.push({ t: performance.now() - startTime, ...sample })
  },
  data() {
    return {
      version: 2,
      application: 'AirDojo',
      recorder: 'camera-lab-v7.0',
      label,
      startedAt,
      truncated,
      sampleCount: samples.length,
      markers: [...markers],
      samples: [...samples],
    }
  },
  download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(this.data())], { type: 'application/json' }),
    )
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `airdojo-${label.replace(/[^a-zA-Z0-9_-]/g, '_')}-${startedAt.replace(/[:.]/g, '-')}.json`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
}

declare global {
  interface Window {
    airdojoCameraTelemetry?: typeof cameraTelemetry
  }
}
if (typeof window !== 'undefined') window.airdojoCameraTelemetry = cameraTelemetry
