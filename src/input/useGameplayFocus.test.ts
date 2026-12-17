import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installGameplayFocus } from './useGameplayFocus'
import { useUIStore } from '@/state/uiStore'

let surface: HTMLDivElement
let cleanup: () => void

describe('gameplay pointer focus', () => {
  beforeEach(() => {
    useUIStore.getState().closePauseMenu()
    surface = document.createElement('div')
    document.body.append(surface)
    cleanup = installGameplayFocus(surface)
  })
  afterEach(() => {
    cleanup()
    surface.remove()
    useUIStore.getState().closePauseMenu()
  })

  it('suppresses mouse navigation during gameplay but not in the pause menu', () => {
    expect(surface.hasAttribute('data-gameplay-input')).toBe(true)
    expect(surface.classList.contains('airdojo-gameplay-focus')).toBe(true)
    const side = new MouseEvent('mousedown', { button: 3, bubbles: true, cancelable: true })
    surface.dispatchEvent(side)
    expect(side.defaultPrevented).toBe(true)
    useUIStore.getState().openPauseMenu()
    expect(surface.hasAttribute('data-gameplay-input')).toBe(false)
    const menu = new MouseEvent('mousedown', { button: 3, bubbles: true, cancelable: true })
    surface.dispatchEvent(menu)
    expect(menu.defaultPrevented).toBe(false)
  })

  it('returns the cursor when a result panel appears and restores gameplay after dismissal', async () => {
    const result = document.createElement('div')
    result.setAttribute('data-pad-result', '')
    surface.append(result)
    await Promise.resolve()
    expect(surface.hasAttribute('data-gameplay-input')).toBe(false)
    result.remove()
    await Promise.resolve()
    expect(surface.hasAttribute('data-gameplay-input')).toBe(true)
  })
})
