import { describe, expect, it } from 'vitest'
import { selectGamepad } from './gamepad'

function pad(id: string, mapping: GamepadMappingType, connected = true): Gamepad {
  return {
    id,
    mapping,
    connected,
    index: 0,
    timestamp: 0,
    axes: [],
    buttons: [],
    vibrationActuator: null,
  } as unknown as Gamepad
}

describe('controller selection', () => {
  it('prefers a standard emulated device over a raw controller', () => {
    const raw = pad('Steam Controller', '')
    const virtual = pad('Xbox virtual controller', 'standard')
    expect(selectGamepad([raw, null, virtual])).toBe(virtual)
  })

  it('retains generic devices when no standard mapping is present', () => {
    const raw = pad('Generic controller', '')
    expect(selectGamepad([null, raw, pad('disconnected', 'standard', false)])).toBe(raw)
  })

  it('returns null when all devices are disconnected', () => {
    expect(selectGamepad([null, pad('disconnected', 'standard', false)])).toBe(null)
  })
})
