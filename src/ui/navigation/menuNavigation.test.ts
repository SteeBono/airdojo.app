import { describe, expect, it } from 'vitest'
import { directionalTarget, stickDirection, verticalRowTarget } from './menuNavigation'

describe('controller menu navigation', () => {
  const origin = { x: 100, y: 100 }
  const items = [
    { item: 'left', x: 50, y: 100 },
    { item: 'right', x: 160, y: 100 },
    { item: 'above', x: 100, y: 60 },
    { item: 'below', x: 100, y: 140 },
    { item: 'diagonal', x: 130, y: 140 },
  ]
  it('selects controls on the intended axis', () => {
    expect(directionalTarget(origin, items, 'left')).toBe('left')
    expect(directionalTarget(origin, items, 'right')).toBe('right')
    expect(directionalTarget(origin, items, 'up')).toBe('above')
    expect(directionalTarget(origin, items, 'down')).toBe('below')
  })
  it('does not select a control behind the current one', () => {
    expect(directionalTarget(origin, [{ item: 'left', x: 20, y: 100 }], 'right')).toBeUndefined()
  })
  it('ignores small movements and uses hysteresis', () => {
    expect(stickDirection(0.3, 0.2)).toBeNull()
    expect(stickDirection(0.55, 0)).toBeNull()
    expect(stickDirection(0.55, 0, 'right')).toBe('right')
    expect(stickDirection(0.4, 0, 'right')).toBeNull()
  })
  it('uses the dominant axis and engine Y convention', () => {
    expect(stickDirection(0.8, 0.65)).toBe('right')
    expect(stickDirection(0.1, -0.8)).toBe('down')
    expect(stickDirection(-0.9, 0.3)).toBe('left')
    expect(stickDirection(0.2, 0.9)).toBe('up')
  })
})

describe('vertical settings rows', () => {
  const rows = [
    { item: 'infinite boost', x: 360, top: 100, bottom: 160 },
    { item: 'restore boost', x: 360, top: 166, bottom: 226 },
    { item: 'auto respawn', x: 360, top: 232, bottom: 292 },
    { item: 'fall recovery', x: 650, top: 298, bottom: 358 },
    { item: 'delay', x: 600, top: 364, bottom: 424 },
  ]
  it('does not skip a full-width toggle in favor of a right-aligned field', () => {
    expect(verticalRowTarget(rows[0]!, rows, 'down')).toBe('restore boost')
    expect(verticalRowTarget(rows[1]!, rows, 'down')).toBe('auto respawn')
    expect(verticalRowTarget(rows[2]!, rows, 'down')).toBe('fall recovery')
    expect(verticalRowTarget(rows[3]!, rows, 'up')).toBe('auto respawn')
    expect(verticalRowTarget(rows[3]!, rows, 'down')).toBe('delay')
    expect(verticalRowTarget(rows[0]!, rows, 'up')).toBeUndefined()
  })
  it('keeps the active column in a binding table without moving within the same row', () => {
    const origin = { x: 600, top: 100, bottom: 150 }
    const bindings = [
      { item: 'same row', x: 400, top: 100, bottom: 150 },
      { item: 'keyboard', x: 400, top: 155, bottom: 205 },
      { item: 'gamepad', x: 600, top: 155, bottom: 205 },
      { item: 'later row', x: 600, top: 210, bottom: 260 },
    ]
    expect(verticalRowTarget(origin, bindings, 'down')).toBe('gamepad')
  })
})
