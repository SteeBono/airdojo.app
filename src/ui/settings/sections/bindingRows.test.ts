import { describe, expect, it } from 'vitest'
import { DEFAULT_BINDINGS } from '@/input/bindings'
import { BINDING_ROWS, gamepadBindingLabel } from './bindingRows'

describe('unified binding table', () => {
  it('covers every keyboard and gamepad action exactly once', () => {
    expect(BINDING_ROWS.map((row) => row.action).sort()).toEqual(
      Object.keys(DEFAULT_BINDINGS.keyboardButtons).sort(),
    )
    expect(BINDING_ROWS.flatMap((row) => (row.button ? [row.button] : [])).sort()).toEqual(
      Object.keys(DEFAULT_BINDINGS.buttons).sort(),
    )
    expect(BINDING_ROWS.filter((row) => row.axis)).toHaveLength(4)
  })
  it('uses the controller family and retains unknown button indices', () => {
    expect(gamepadBindingLabel(5, 'DualSense')).toBe('R1')
    expect(gamepadBindingLabel(5, 'Xbox')).toBe('RB')
    expect(gamepadBindingLabel(5, null)).toBe('RB / R1')
    expect(gamepadBindingLabel(21, null)).toBe('Button 21')
  })
})
