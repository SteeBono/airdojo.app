import type { Bindings } from '@/input/bindings'
import type { GamepadSnapshot } from '@/input/gamepad'
import type { CarControlsInput, CarTelemetry } from '@/physics/engine'
import type { CarControlSensitivity } from './carControls'

/** Opt-in local diagnostic. Never changes the controls or physics. */
const MAX_TICKS = 12000
const MAX_INPUTS = 12000
const MAX_FRAMES = 12000
let running = false
let truncated = false
let startMs = 0
let startedAt = ''
let inputs: object[] = []
let ticks: object[] = []
let frames: object[] = []
let markers: object[] = []
let inputIds = new WeakMap<CarControlsInput, number>()
interface Presentation {
  carId: number
  generation: number
  respawnId: number
  interpolationAlpha: number | null
  tickIndex: number | null
  position: readonly number[]
  quaternion: readonly number[]
  linearVelocity: readonly number[]
  angularVelocity: readonly number[]
  wheelsWithContact: readonly boolean[]
}
let presentations = new WeakMap<CarControlsInput, Presentation>()
const lastTicks = new Map<string, { tickIndex: number; respawnId: number }>()
const carKey = (generation: number, carId: number) => `${generation}:${carId}`
const elapsed = () => performance.now() - startMs
function halt() {
  running = false
  truncated = true
}

export const inputTelemetry = {
  get running() {
    return running
  },
  get count() {
    return ticks.length
  },
  start() {
    inputs = []
    ticks = []
    frames = []
    markers = []
    inputIds = new WeakMap()
    presentations = new WeakMap()
    lastTicks.clear()
    startedAt = new Date().toISOString()
    startMs = performance.now()
    truncated = false
    running = true
  },
  stop() {
    running = false
  },
  mark(label: string) {
    if (running) markers.push({ t: elapsed(), tick: ticks.length, label })
  },
  captureInput(
    controls: CarControlsInput,
    snapshot: GamepadSnapshot,
    bindings: Bindings,
    deadzone: number,
    settings: CarControlSensitivity & { dodgeDeadzone: number },
    ready: boolean,
  ) {
    if (!running) return
    if (inputs.length >= MAX_INPUTS) {
      halt()
      return
    }
    const pad = snapshot.rawGamepad
    const id = inputs.length
    inputIds.set(controls, id)
    inputs.push({
      id,
      t: elapsed(),
      ready,
      deadzone,
      settings: { ...settings },
      bindings: {
        stick: bindings.stick,
        buttons: { ...bindings.buttons },
      },
      // Same sample used by the gameplay mapper, including when the UI gate neutralizes controls.
      rawGamepad: pad
        ? {
            ...pad,
            sampledAt: pad.sampledAt - startMs,
            axes: [...pad.axes],
            buttons: pad.buttons.map((b) => ({ ...b })),
          }
        : null,
      snapshot: {
        connected: snapshot.connected,
        id: snapshot.id,
        stick: { ...snapshot.stick },
        rawStick: snapshot.rawStick ? { ...snapshot.rawStick } : null,
        analogThrottle: snapshot.analogThrottle ? { ...snapshot.analogThrottle } : null,
        buttons: { ...snapshot.buttons },
      },
      controls: { ...controls },
    })
  },
  captureTick(
    requested: CarControlsInput,
    applied: CarControlsInput,
    telemetry: CarTelemetry,
    respawnId: number,
    carId: number,
    generation = 0,
  ) {
    if (!running) return
    const inputId = inputIds.get(requested)
    if (inputId === undefined) return // Ignore scripted/idle vehicles.
    if (ticks.length >= MAX_TICKS) {
      halt()
      return
    }
    lastTicks.set(carKey(generation, carId), { tickIndex: ticks.length, respawnId })
    ticks.push({
      t: elapsed(),
      tick: ticks.length,
      inputId,
      carId,
      generation,
      respawnId,
      controls: { ...applied },
      position: [...telemetry.position],
      quaternion: [...telemetry.orientation.quaternion],
      linearVelocity: [...telemetry.linearVelocity],
      angularVelocity: [...telemetry.angularVelocity],
      wheelsWithContact: [...telemetry.wheelsWithContact],
      isOnGround: telemetry.isOnGround,
      isJumping: telemetry.isJumping,
      hasJumped: telemetry.hasJumped,
      isFlipping: telemetry.isFlipping,
      hasFlipped: telemetry.hasFlipped,
      hasDoubleJumped: telemetry.hasDoubleJumped,
      boost: telemetry.boost,
      isSupersonic: telemetry.isSupersonic,
    })
  },
  capturePresentation(
    requested: CarControlsInput,
    telemetry: CarTelemetry,
    respawnId: number,
    carId: number,
    generation: number,
    interpolationAlpha: number | null,
  ) {
    if (!running || !inputIds.has(requested)) return
    const last = lastTicks.get(carKey(generation, carId))
    presentations.set(requested, {
      carId,
      generation,
      respawnId,
      interpolationAlpha,
      tickIndex: last?.respawnId === respawnId ? last.tickIndex : null,
      position: [...telemetry.position],
      quaternion: [...telemetry.orientation.quaternion],
      linearVelocity: [...telemetry.linearVelocity],
      angularVelocity: [...telemetry.angularVelocity],
      wheelsWithContact: [...telemetry.wheelsWithContact],
    })
  },
  captureFrame(requested: CarControlsInput, frame: object) {
    if (!running) return
    const inputId = inputIds.get(requested)
    if (inputId === undefined) return
    if (frames.length >= MAX_FRAMES) {
      halt()
      return
    }
    const physics = presentations.get(requested) ?? null
    frames.push({
      ...frame,
      t: elapsed(),
      inputId,
      tickIndex: physics?.tickIndex ?? null,
      physics,
    })
  },
  data() {
    return {
      version: 1,
      presentationVersion: 1,
      application: 'AirDojo',
      startedAt,
      truncated,
      units: 'Three scene units, Y up, rad/s',
      sampleCount: ticks.length,
      inputs: [...inputs],
      ticks: [...ticks],
      frameCount: frames.length,
      frames: [...frames],
      markers: [...markers],
    }
  },
  download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(this.data())], { type: 'application/json' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = `airdojo-controls-${startedAt.replace(/[:.]/g, '-')}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  },
}
declare global {
  interface Window {
    airdojoInputTelemetry?: typeof inputTelemetry
  }
}
if (typeof window !== 'undefined') window.airdojoInputTelemetry = inputTelemetry
