import { describe, expect, it } from 'vitest'
import type { GamepadSnapshot } from './gamepad'
import { createGameplayInputGate } from './gameplayInputGate'

function snapshot(overrides: Partial<GamepadSnapshot> = {}): GamepadSnapshot {
  return {
    connected: true, id: 'DualSense', stick: { x: 0, y: 0 }, cameraStick: { x: 0, y: 0 },
    buttons: { rollLeft: false, rollRight: false, powerslide: false, freeAirRoll: false, accelerate: false, boost: false, reverse: false, jump: false, reset: false, respawn: false, rearView: false, ballCam: false, ballOnRoof: false, ballInFront: false, ballPass: false, ballLaunch: false },
    rawButtonsPressed: [], ...overrides,
  }
}

const jump = snapshot({ rawButtonsPressed: [true], buttons: { ...snapshot().buttons, jump: true } })

describe('gameplay input ownership', () => {
  it('passes driving inputs when UI is closed', () => {
    expect(createGameplayInputGate().filter(jump, false).snapshot.buttons.jump).toBe(true)
  })
  it('suppresses menu confirmation and waits for release after closing', () => {
    const gate = createGameplayInputGate()
    expect(gate.filter(jump, true).snapshot.buttons.jump).toBe(false)
    expect(gate.filter(jump, false).ready).toBe(false)
    expect(gate.filter(snapshot(), false).ready).toBe(true)
    expect(gate.filter(jump, false).snapshot.buttons.jump).toBe(true)
  })
  it('also suppresses a held stick after a route or exercise change', () => {
    const gate = createGameplayInputGate()
    gate.requestRelease()
    const held = snapshot({ stick: { x: 0.8, y: 0 } })
    expect(gate.filter(held, false).snapshot.stick.x).toBe(0)
    expect(gate.filter(snapshot(), false).ready).toBe(true)
    expect(gate.filter(held, false).snapshot.stick.x).toBe(0.8)
  })
  it('reserves the physical Start/Options button', () => {
    const gate = createGameplayInputGate()
    const start = snapshot({ rawButtonsPressed: Array.from({ length: 10 }, (_, i) => i === 9) })
    expect(gate.filter(start, false).ready).toBe(false)
    expect(gate.filter(snapshot(), false).ready).toBe(true)
  })
})
