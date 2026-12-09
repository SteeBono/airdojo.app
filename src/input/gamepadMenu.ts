import { useEffect } from 'react'
import { gamepadManager, type GamepadSnapshot } from './gamepad'
import { activateAudio } from '@/audio/AudioActivation'
import { useSettingsStore } from '@/state/settingsStore'
import { useUIStore } from '@/state/uiStore'
import { requestGameplayRelease } from './gameplayInput'
import { directionalTarget, stickDirection, type Direction } from './menuNavigation'

const selector = 'button, a[href], input:not([type="hidden"]), select, textarea, [data-pad-focus]'

function controls(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    if (
      el.matches(':disabled, [aria-disabled="true"], [tabindex="-1"]') ||
      el.closest('[inert], [hidden], [aria-hidden="true"], dialog:not([open])')
    )
      return false
    const r = el.getBoundingClientRect()
    return (
      r.width > 0 &&
      r.height > 0 &&
      getComputedStyle(el).visibility === 'visible' &&
      getComputedStyle(el).pointerEvents !== 'none'
    )
  })
}

function focus(el: HTMLElement) {
  document.documentElement.setAttribute('data-gamepad-navigation', 'true')
  el.focus({ preventScroll: true })
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function preferred(root: ParentNode, paused: boolean): HTMLElement | undefined {
  const items = controls(root)
  return (
    items.find((el) => el.hasAttribute('data-pad-cancel')) ??
    (paused && root === document
      ? items.find((el) => el.hasAttribute('data-pad-resume'))
      : undefined) ??
    items.find((el) => el.hasAttribute('data-pad-primary')) ??
    items.find((el) => el.matches('nav a[aria-current="page"]')) ??
    items[0]
  )
}

function center(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

function changeValue(el: HTMLElement, delta: number): boolean {
  if (el.hasAttribute('data-pad-adjust')) {
    el.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: delta < 0 ? 'ArrowLeft' : 'ArrowRight',
        bubbles: true,
        cancelable: true,
      }),
    )
    return true
  }
  if (el instanceof HTMLInputElement && ['range', 'number'].includes(el.type)) {
    const previous = el.value
    try {
      if (delta > 0) el.stepUp()
      else el.stepDown()
    } catch {
      return false
    }
    const next = el.value
    // Restore then use the native setter: React's controlled input tracker must see a change.
    if (next !== previous) {
      el.value = previous
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, next)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    return true
  }
  if (el instanceof HTMLSelectElement) {
    const options = Array.from(el.options)
    let next = el.selectedIndex + delta
    while (next >= 0 && next < options.length && options[next]?.disabled) next += delta
    if (next >= 0 && next < options.length) {
      el.selectedIndex = next
      el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    return true
  }
  return false
}

function scrollable(el: HTMLElement) {
  return el.scrollHeight > el.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(el).overflowY)
}

function scroll(root: ParentNode, delta: number) {
  let parent = document.activeElement instanceof HTMLElement ? document.activeElement : null
  while (parent && parent !== document.body) {
    if (scrollable(parent)) {
      parent.scrollBy({ top: delta, behavior: 'instant' })
      return
    }
    parent = parent.parentElement
  }
  const panel = Array.from(root.querySelectorAll<HTMLElement>('[data-pad-scroll]')).find(scrollable)
  panel?.scrollBy({ top: delta, behavior: 'instant' })
}

function move(root: ParentNode, direction: Direction, paused: boolean) {
  const items = controls(root)
  const current = document.activeElement as HTMLElement | null
  if (!items.length) return
  if (!current || !items.includes(current)) {
    const first = preferred(root, paused)
    if (first) focus(first)
    return
  }
  if (
    (direction === 'left' || direction === 'right') &&
    changeValue(current, direction === 'left' ? -1 : 1)
  )
    return
  const target = directionalTarget(
    center(current),
    items.filter((el) => el !== current).map((el) => ({ item: el, ...center(el) })),
    direction,
  )
  if (target) focus(target)
  else if (direction === 'up' || direction === 'down') scroll(root, direction === 'up' ? -140 : 140)
}

function cycleTabs(root: ParentNode, delta: number) {
  const tabs = root.querySelector<HTMLElement>('[data-pad-tabs]')
  if (!tabs) return false
  const items = controls(tabs)
  if (!items.length) return false
  const selected = items.findIndex(
    (el) =>
      el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-selected') === 'true',
  )
  const next = items[(Math.max(0, selected) + delta + items.length) % items.length]!
  focus(next)
  next.click()
  return true
}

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
export function useGamepadMenu(pathname: string, gameplay: boolean) {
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
    const onMouse = () => document.documentElement.removeAttribute('data-gamepad-navigation')
    window.addEventListener('pointerdown', onMouse)
    const unsubscribe = gamepadManager.subscribe(() => {
      const pad = gamepadManager.getSnapshot()
      const previous = last
      last = pad
      if (!pad.connected) {
        if (previous.connected) clearFocus()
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
      if (pad.rawButtonsPressed.some((down, i) => down && !previous.rawButtonsPressed[i]))
        activateAudio()
      const dialog = document.querySelector<HTMLDialogElement>('dialog[open]')
      const capturing = !!document.querySelector('[data-pad-capture="true"]')
      const paused = useUIStore.getState().isPauseMenuOpen
      const result = document.querySelector<HTMLElement>('[data-pad-result]')
      const active = !gameplay || paused || !!result || !!dialog
      const scope = `${pathname}:${active}:${paused}:${!!result}:${dialog?.getAttribute('aria-labelledby') ?? !!dialog}:${capturing}:${pad.connected}`
      if (scope !== previousScope) {
        previousScope = scope
        needsRelease = true
        lastDirection = null
        if (!active || !pad.connected) clearFocus()
      }
      if (!pad.connected || capturing || !active) return
      if (dialog && !dialog.hasAttribute('data-pad-dialog')) return
      const root = dialog ?? (result && !paused ? result : document)
      if (needsRelease) {
        if (direction || pad.rawButtonsPressed.some(Boolean)) return
        needsRelease = false
        if (paused || result || dialog) {
          const first = preferred(root, paused)
          if (first) focus(first)
        }
      }
      // Options is owned by usePauseMenu. Never send another action in that frame.
      if (pad.rawButtonsPressed[9]) return
      if (pressed(1)) {
        if (dialog) {
          dialog.querySelector<HTMLElement>('[data-pad-cancel]')?.click()
          return
        }
        if (paused) {
          requestGameplayRelease()
          useUIStore.getState().closePauseMenu()
          return
        }
        if (!gameplay) {
          const nav = document.querySelector<HTMLElement>('nav a[aria-current="page"]')
          if (nav) focus(nav)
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
        lastScrollAt = now
        scroll(root, -right.y * 22)
      }
    })
    return () => {
      unsubscribe()
      window.removeEventListener('pointerdown', onMouse)
      clearFocus()
    }
  }, [pathname, gameplay])
}
