import { describe, it, expect } from 'vitest'
import { inputTelemetry } from './inputTelemetryRecorder'
import { DEFAULT_BINDINGS } from '@/input/bindings'
import type { CarTelemetry, CarControlsInput } from '@/physics/engine'
import type { GamepadSnapshot } from '@/input/gamepad'

const controls: CarControlsInput = {
  throttle: 0.4,
  steer: 0,
  pitch: 0,
  yaw: 0,
  roll: 0,
  jump: false,
  boost: false,
  handbrake: false,
}
const snapshot = {
  connected: true,
  id: 'pad',
  stick: { x: 0, y: 0 },
  rawStick: { x: 0.05, y: 0 },
  analogThrottle: { accelerate: 0.4, reverse: 0 },
  buttons: {},
  rawGamepad: {
    index: 1,
    id: 'pad',
    timestamp: 5,
    sampledAt: performance.now(),
    axes: [0.05, 0],
    buttons: [{ pressed: true, value: 0.4 }],
  },
} as GamepadSnapshot
const telemetry: CarTelemetry = {
  position: [1, 2, 3],
  orientation: {
    quaternion: [0, 0, 0, 1],
  },
  linearVelocity: [1, 0, 0],
  angularVelocity: [0, 0, 0],
  wheelsWithContact: [true, true, true, true],
  isOnGround: true,
  boost: 100,
  isSupersonic: false,
  isJumping: false,
  hasJumped: false,
  isFlipping: false,
  hasFlipped: false,
  hasDoubleJumped: false,
}
const settings = {
  steeringSensitivity: 1,
  aerialSensitivity: 1,
  dodgeDeadzone: 0.5,
  analogThrottle: true,
  deadzoneMode: 'radial',
} as const
const input = (c: CarControlsInput = controls) =>
  inputTelemetry.captureInput(c, snapshot, DEFAULT_BINDINGS, 0.15, settings, true)

describe('presentation telemetry', () => {
  it('records the actual polled sample, native pose and actual interpolation alpha', () => {
    inputTelemetry.start()
    input()
    inputTelemetry.captureTick(controls, controls, telemetry, 2, 1, 4)
    inputTelemetry.capturePresentation(controls, telemetry, 2, 1, 4, 0.25)
    inputTelemetry.captureFrame(controls, { quaternion: [0, 0, 0, 1] })
    inputTelemetry.stop()
    const d = inputTelemetry.data()
    expect(d.sampleCount).toBe(1)
    expect(d.frameCount).toBe(1)
    expect(d.inputs[0]).toMatchObject({
      rawGamepad: { axes: [0.05, 0] },
      controls: { throttle: 0.4 },
    })
    expect(d.frames[0]).toMatchObject({
      inputId: 0,
      tickIndex: 0,
      physics: {
        carId: 1,
        generation: 4,
        respawnId: 2,
        interpolationAlpha: 0.25,
        position: [1, 2, 3],
      },
    })
  })
  it('does not attach a prior-generation or pre-respawn tick to a rendered frame', () => {
    inputTelemetry.start()
    input()
    inputTelemetry.captureTick(controls, controls, telemetry, 1, 1, 4)
    inputTelemetry.capturePresentation(controls, telemetry, 2, 1, 4, null)
    inputTelemetry.captureFrame(controls, {})
    inputTelemetry.capturePresentation(controls, telemetry, 1, 1, 5, null)
    inputTelemetry.captureFrame(controls, {})
    expect(inputTelemetry.data().frames).toMatchObject([{ tickIndex: null }, { tickIndex: null }])
    inputTelemetry.stop()
  })
  it('ignores unregistered inputs and clears all recordings on start', () => {
    inputTelemetry.start()
    inputTelemetry.captureFrame(controls, {})
    inputTelemetry.captureTick(controls, controls, telemetry, 1, 1)
    expect(inputTelemetry.data().frameCount).toBe(0)
    expect(inputTelemetry.data().sampleCount).toBe(0)
    input()
    inputTelemetry.captureFrame(controls, {})
    inputTelemetry.start()
    expect(inputTelemetry.data().frameCount).toBe(0)
    inputTelemetry.stop()
  })
})
