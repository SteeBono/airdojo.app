import { describe, it, expect } from 'vitest'
import { applyStickResponse, unitButton } from './controlResponse'

describe('gamepad response curves', () => {
  it('uses radial response by default', () => {
    const raw = { x: 0.14, y: -0.4 }
    expect(applyStickResponse(raw, 0.15)).toEqual(applyStickResponse(raw, 0.15, 'radial'))
  })
  it('rescales axial deflection continuously from the deadzone', () => {
    const v = applyStickResponse({ x: 0.575, y: -0.575 }, 0.15, 'axial')
    expect(v.x).toBeCloseTo(0.5)
    expect(v.y).toBeCloseTo(-0.5)
    expect(applyStickResponse({ x: 0.15, y: 0.14 }, 0.15, 'axial')).toEqual({ x: 0, y: 0 })
  })
  it('preserves radial direction and full magnitude', () => {
    const v = applyStickResponse({ x: 0.6, y: 0.8 }, 0.15, 'radial')
    expect(v.x).toBeCloseTo(0.6)
    expect(v.y).toBeCloseTo(0.8)
    const diagonal = applyStickResponse({ x: 1, y: 1 }, 0.15, 'radial')
    expect(Math.hypot(diagonal.x, diagonal.y)).toBeCloseTo(1)
    expect(diagonal.x).toBeCloseTo(diagonal.y)
  })
  it('radial and axial deadzones differ on small diagonals', () => {
    expect(applyStickResponse({ x: 0.12, y: 0.12 }, 0.15, 'axial')).toEqual({ x: 0, y: 0 })
    expect(applyStickResponse({ x: 0.12, y: 0.12 }, 0.15, 'radial').x).toBeGreaterThan(0)
  })
  it('clamps invalid axes and trigger values', () => {
    expect(unitButton(NaN)).toBe(0)
    expect(unitButton(-0.2)).toBe(0)
    expect(unitButton(2)).toBe(1)
    expect(applyStickResponse({ x: Infinity, y: 2 }, 0.15, 'radial')).toEqual({ x: 0, y: 1 })
  })
})
