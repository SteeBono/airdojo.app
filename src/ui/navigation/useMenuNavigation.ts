import { playMenuSound } from '@/ui/audio/menuSound'
import { useEffect } from 'react'
import { gamepadManager, type GamepadSnapshot } from '@/input/gamepad'
import { activateAudio } from '@/audio/AudioActivation'
import { useSettingsStore } from '@/state/settingsStore'
import { useUIStore } from '@/state/uiStore'
import { requestGameplayRelease } from '@/input/gameplayInput'
import { stickDirection, type Direction } from './menuNavigation'
import { controls, focus, preferred, scroll, move, cycleTabs } from './menuFocus'
import { keyboardMenuDirection } from './keyboardMenuNavigation'
import { getMenuInput, setMenuInput } from './menuInput'

function physicalSticks(pad: GamepadSnapshot) {
  const leftDrives = useSettingsStore.getState().bindings.stick === 'left'
  return {
    left: leftDrives ? pad.stick : pad.cameraStick,
    right: leftDrives ? pad.cameraStick : pad.stick,
  }
}

function directionOf(pad: GamepadSnapshot, previous: Direction | null): Direction | null {
  const b = pad.rawButtonsPressed
  if (b[12]) return 'up'
  if (b[13]) return 'down'
  if (b[14]) return 'left'
  if (b[15]) return 'right'
  const { left } = physicalSticks(pad)
  return stickDirection(left.x, left.y, previous)
}

/** Single app-wide UI navigator. All dialogs are exclusive focus scopes. */
export function useMenuNavigation(pathname: string, gameplay: boolean) {
  useEffect(() => {
    let last = gamepadManager.getSnapshot()
    let lastDirection: Direction | null = null
    let repeatAt = 0
    let previousScope = ''
    let needsRelease = true
    let lastScrollAt = 0
    const clearFocus = () => {
      if (
        document.documentElement.hasAttribute('data-gamepad-navigation') &&
        document.activeElement instanceof HTMLElement
      )
        document.activeElement.blur()
      document.documentElement.removeAttribute('data-gamepad-navigation')
    }
    const menuRoot = () =>
      document.querySelector<HTMLElement>('[data-menu-navigation-root]') ?? document
    const onMouse = () => {
      setMenuInput('mouse')
      document.documentElement.removeAttribute('data-gamepad-navigation')
    }
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return
      if (document.querySelector('dialog[open], [data-pad-capture="true"]')) return
      setMenuInput('keyboard')
      const paused = useUIStore.getState().isPauseMenuOpen
      const result =
        gameplay && !paused ? document.querySelector<HTMLElement>('[data-pad-result]') : null
      if (gameplay && !paused && !result) return
      const root = menuRoot()
      // Escape belongs to usePauseMenu during gameplay and to native dialogs during capture.
      if (!gameplay && event.key === 'Escape' && !event.repeat) {
        const back = root.querySelector<HTMLElement>('[data-menu-back]')
        if (back) {
          event.preventDefault()
          back.click()
        }
        return
      }
      // Legacy pages retain native field behaviors; game screens use spatial navigation.
      if (gameplay && document.querySelector('[data-gameplay-blocked]')) return
      const spatial = result ?? root.querySelector<HTMLElement>('[data-menu-spatial]')
      if (!spatial) return
      const direction = keyboardMenuDirection(event.key)
      if (event.target instanceof HTMLInputElement && event.target.matches('.game-slider')) {
        // Preserve native left/right/Home/End, but use vertical arrows/W/S for rows.
        if (
          direction === 'up' ||
          direction === 'down' ||
          (direction && !event.key.startsWith('Arrow'))
        ) {
          event.preventDefault()
          move(spatial, direction, paused)
        }
        return
      }
      if (event.target instanceof HTMLSelectElement && direction) {
        event.preventDefault()
        move(spatial, direction, paused)
        return
      }
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, select, [contenteditable="true"]')
      )
        return
      if (direction) {
        event.preventDefault()
        move(spatial, direction, paused)
      } else if (event.key === 'Enter') {
        if (event.repeat) {
          event.preventDefault()
          return
        }
        const current = document.activeElement
        if (!current || current === document.body) {
          event.preventDefault()
          const first = preferred(spatial, paused)
          if (first) {
            focus(first)
            first.click()
          }
        }
      }
    }
    // A lazy route may not have committed its controls on the first animation frame.
    // Observe only until the initial spatial scope appears; never refocus on later updates.
    let focusObserver: MutationObserver | undefined
    const initialFocus = () => {
      const spatial = menuRoot().querySelector<HTMLElement>('[data-menu-spatial]')
      if (!spatial) return
      focusObserver?.disconnect()
      if (getMenuInput() === 'mouse') return
      if (document.querySelector('dialog[open], [data-pad-capture="true"]')) return
      if (spatial.contains(document.activeElement)) return
      const first = preferred(spatial, false)
      if (first) focus(first)
    }
    if (!gameplay) {
      focusObserver = new MutationObserver(initialFocus)
      focusObserver.observe(menuRoot(), { childList: true, subtree: true })
    }
    const initialFocusFrame = requestAnimationFrame(initialFocus)
    window.addEventListener('pointerdown', onMouse)
    window.addEventListener('pointermove', onMouse)
    window.addEventListener('keydown', onKey)
    const unsubscribe = gamepadManager.subscribe(() => {
      const pad = gamepadManager.getSnapshot()
      const previous = last
      last = pad
      if (!pad.connected) {
        if (previous.connected && getMenuInput() === 'gamepad') {
          clearFocus()
          setMenuInput('keyboard')
        }
        previousScope = ''
        lastDirection = null
        needsRelease = true
        return
      }
      const direction = directionOf(pad, lastDirection)
      const pressed = (i: number) => !!pad.rawButtonsPressed[i] && !previous.rawButtonsPressed[i]
      // Chromium grants transient user activation on a physical gamepad button press (same
      // primitive as a trusted click/keydown) — call this synchronously, right here, so gamepad-only
      // menu confirmation can unlock audio the same way a real click does. See AudioActivation.ts.
      const buttonPressed = pad.rawButtonsPressed.some(
        (down, i) => down && !previous.rawButtonsPressed[i],
      )
      if (buttonPressed) {
        setMenuInput('gamepad')
        activateAudio()
      }
      const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
      const capturing = !!document.querySelector('[data-pad-capture="true"]')
      const paused = useUIStore.getState().isPauseMenuOpen
      const result = document.querySelector<HTMLElement>('[data-pad-result]')
      const loading = document.querySelector<HTMLElement>('[data-gameplay-blocked]')
      const active = !gameplay || paused || !!result || !!dialog || !!loading
      const pauseSettings = document.querySelector<HTMLElement>('[data-pause-settings]')
      const scope = `${pathname}:${active}:${paused}:${!!pauseSettings}:${!!result}:${dialog?.getAttribute('aria-labelledby') ?? !!dialog}:${capturing}:${!!loading}:${pad.connected}`
      if (scope !== previousScope) {
        previousScope = scope
        needsRelease = true
        lastDirection = null
        if (!active || !pad.connected) clearFocus()
      }
      if (!pad.connected || capturing || !active) return
      if (dialog && !dialog.hasAttribute('data-pad-dialog')) return
      const pageRoot = menuRoot()
      const spatialRoot =
        !gameplay || paused ? pageRoot.querySelector<HTMLElement>('[data-menu-spatial]') : null
      const root = dialog ?? loading ?? (result && !paused ? result : (spatialRoot ?? pageRoot))
      if (needsRelease) {
        if (direction || pad.rawButtonsPressed.some(Boolean)) return
        needsRelease = false
        if ((paused || result || dialog || loading) && getMenuInput() === 'gamepad') {
          const first = preferred(root, paused)
          if (first) focus(first)
        }
      }
      if (direction) setMenuInput('gamepad')
      // Options is owned by usePauseMenu. Never send another action in that frame.
      if (pad.rawButtonsPressed[9]) return
      if (pressed(1)) {
        if (dialog) {
          dialog.querySelector<HTMLElement>('[data-pad-cancel]')?.click()
          return
        }
        if (loading) return
        if (paused) {
          const back = root.querySelector<HTMLElement>('[data-pause-back]')
          if (back) {
            back.click()
            return
          }
          if (root.querySelector('[data-pad-resume]:disabled')) return
          requestGameplayRelease()
          playMenuSound('back')
          useUIStore.getState().closePauseMenu()
          return
        }
        if (!gameplay) {
          menuRoot().querySelector<HTMLElement>('[data-menu-back]')?.click()
        }
        return
      }
      if (!dialog && (pressed(4) || pressed(5)) && cycleTabs(root, pressed(4) ? -1 : 1)) return
      if (pressed(0)) {
        document.documentElement.setAttribute('data-gamepad-navigation', 'true')
        const items = controls(root)
        const current = document.activeElement as HTMLElement | null
        if (!current || !items.includes(current)) {
          const first = preferred(root, paused)
          if (first) focus(first)
          return
        }
        if (current.hasAttribute('data-pad-commit')) {
          current.blur()
          if (current.isConnected) focus(current)
          return
        }
        if (
          current.hasAttribute('data-pad-adjust') ||
          (current instanceof HTMLInputElement &&
            ['range', 'number', 'text'].includes(current.type)) ||
          current instanceof HTMLSelectElement ||
          current instanceof HTMLTextAreaElement
        )
          return
        requestGameplayRelease()
        current.click()
        return
      }
      const now = performance.now()
      if (direction && (direction !== lastDirection || now >= repeatAt)) {
        repeatAt = now + (direction !== lastDirection ? 320 : 100)
        move(root, direction, paused)
      }
      lastDirection = direction
      const { right } = physicalSticks(pad)
      if (Math.abs(right.y) > 0.55 && now - lastScrollAt >= 35) {
        setMenuInput('gamepad')
        lastScrollAt = now
        scroll(root, -right.y * 22)
      }
    })
    return () => {
      unsubscribe()
      window.removeEventListener('pointerdown', onMouse)
      window.removeEventListener('pointermove', onMouse)
      window.removeEventListener('keydown', onKey)
      focusObserver?.disconnect()
      cancelAnimationFrame(initialFocusFrame)
      clearFocus()
    }
  }, [pathname, gameplay])
}
