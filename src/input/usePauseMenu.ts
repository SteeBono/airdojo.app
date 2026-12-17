import { playMenuSound } from '@/ui/audio/menuSound'
import { justUnlockedPointer } from './useGameplayFocus'
import { requestGameplayRelease } from './gameplayInput'
import { useCallback, useEffect, useRef } from 'react'
import { gamepadManager } from './gamepad'
import { useUIStore } from '@/state/uiStore'

export function usePauseMenu(enabled = true) {
  const isOpen = useUIStore((s) => s.isPauseMenuOpen)
  const openAction = useUIStore((s) => s.openPauseMenu)
  const closeAction = useUIStore((s) => s.closePauseMenu)
  const toggleAction = useUIStore((s) => s.togglePauseMenu)
  const open = useCallback(() => {
    requestGameplayRelease()
    openAction()
  }, [openAction])
  const close = useCallback(() => {
    requestGameplayRelease()
    closeAction()
  }, [closeAction])
  const toggle = useCallback(() => {
    requestGameplayRelease()
    toggleAction()
  }, [toggleAction])

  const previousRef = useRef(false)

  useEffect(() => {
    previousRef.current = Boolean(gamepadManager.getSnapshot().rawButtonsPressed[9])

    return gamepadManager.subscribe(() => {
      const pad = gamepadManager.getSnapshot()

      const pressed = pad.connected && Boolean(pad.rawButtonsPressed[9])

      const wasPressed = previousRef.current
      previousRef.current = pressed

      if (
        enabled &&
        pressed &&
        !wasPressed &&
        !document.querySelector('dialog[open], [data-pad-capture=true]')
      ) {
        const back = document.querySelector<HTMLElement>('[data-pause-back]')
        if (back) back.click()
        else if (!document.querySelector('[data-pad-resume]:disabled, [data-gameplay-blocked]')) {
          playMenuSound(useUIStore.getState().isPauseMenuOpen ? 'back' : 'confirm')
          toggle()
        }
      }
    })
  }, [enabled, toggle])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        !enabled ||
        event.repeat ||
        document.querySelector('dialog[open], [data-pad-capture=true]')
      )
        return
      if (event.key !== 'Escape' || justUnlockedPointer()) return

      event.preventDefault()
      const back = document.querySelector<HTMLElement>('[data-pause-back]')
      if (back) back.click()
      else if (!document.querySelector('[data-pad-resume]:disabled, [data-gameplay-blocked]')) {
        playMenuSound(useUIStore.getState().isPauseMenuOpen ? 'back' : 'confirm')
        toggle()
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [enabled, toggle])

  useEffect(() => {
    if (!enabled) close()
  }, [enabled, close])

  return {
    isOpen,
    open,
    close,
    toggle,
  }
}
