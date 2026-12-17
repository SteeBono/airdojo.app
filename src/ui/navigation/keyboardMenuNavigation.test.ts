import { describe, expect, it } from 'vitest'
import { keyboardMenuDirection } from './keyboardMenuNavigation'

describe('keyboard menu navigation', () => {
  it.each([
    ['ArrowUp', 'up'],
    ['w', 'up'],
    ['W', 'up'],
    ['ArrowDown', 'down'],
    ['s', 'down'],
    ['ArrowLeft', 'left'],
    ['a', 'left'],
    ['ArrowRight', 'right'],
    ['D', 'right'],
  ])('maps %s to %s', (key, direction) => {
    expect(keyboardMenuDirection(key)).toBe(direction)
  })
  it.each(['Escape', 'Enter', 'Tab', 'Shift', 'q', 'r', ' '])(
    'does not capture %s as direction',
    (key) => {
      expect(keyboardMenuDirection(key)).toBeNull()
    },
  )
})
