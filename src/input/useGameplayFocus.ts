import { playMenuSound } from '@/ui/audio/menuSound'
import { useEffect, type RefObject } from 'react'
import { useUIStore } from '@/state/uiStore'
import { gameplayBlocked, requestGameplayRelease } from './gameplayInput'
import { keyboardManager } from './keyboardFallback'

let lastUnexpectedUnlock = -Infinity

/** Escape can be consumed by the browser when it exits Pointer Lock. */
export function justUnlockedPointer(): boolean {
  return performance.now() - lastUnexpectedUnlock < 300
}

/** Only the active gameplay surface owns the pointer; menus never do. */
export function installGameplayFocus(element: HTMLDivElement): () => void {
  let active = false
  let wasLocked = false
  let intentionalUnlock = false
  const isActive = () => !document.hidden && !gameplayBlocked()
  const update = () => {
    const next = isActive()
    if (next === active) return
    active = next
    element.toggleAttribute('data-gameplay-input', active)
    element.classList.toggle('airdojo-gameplay-focus', active)
    requestGameplayRelease()
    if (
      active &&
      document.activeElement instanceof HTMLElement &&
      element.contains(document.activeElement)
    ) {
      document.activeElement.blur()
    }
    if (!active && document.pointerLockElement === element) {
      intentionalUnlock = true
      document.exitPointerLock()
    }
  }

  const onLockChange = () => {
    const locked = document.pointerLockElement === element
    if (locked && !isActive()) {
      intentionalUnlock = true
      document.exitPointerLock()
    }
    if (wasLocked && !locked) {
      if (!intentionalUnlock && isActive()) {
        lastUnexpectedUnlock = performance.now()
        playMenuSound('confirm')
        useUIStore.getState().openPauseMenu()
      }
      intentionalUnlock = false
      keyboardManager.clearMouse()
      requestGameplayRelease()
    }
    wasLocked = locked
  }

  const requestLock = (event: MouseEvent) => {
    if (!isActive() || document.pointerLockElement || !element.requestPointerLock) return
    if (!(event.target instanceof Element) || !element.contains(event.target)) return
    // Menu widgets remain usable without a lock. Resume is a user gesture as well.
    const control = event.target.closest('button, a, input, select, textarea, [role="button"]')
    if (control && !control.hasAttribute('data-pad-resume')) return
    if (event.button !== 0 || !event.isTrusted) return
    try {
      // Older browsers return void; a denial must not prevent ordinary mouse input.
      void Promise.resolve(element.requestPointerLock()).catch(() => undefined)
    } catch {
      // CSS cursor hiding is still available when Pointer Lock is unsupported or denied.
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || document.pointerLockElement !== element) return
    event.preventDefault()
    event.stopImmediatePropagation()
    playMenuSound('confirm')
    useUIStore.getState().openPauseMenu()
  }

  const suppressMouseDefault = (event: MouseEvent) => {
    if (!isActive() || !element.hasAttribute('data-gameplay-input')) return
    // Do not break ordinary primary-button UI activation when lock is unavailable.
    if (event.type === 'contextmenu' || event.button !== 0) event.preventDefault()
  }
  const suppressKeyDefault = (event: KeyboardEvent) => {
    if (!isActive() || !element.hasAttribute('data-gameplay-input')) return
    if (
      event.target instanceof Element &&
      event.target.closest('input, textarea, select, [contenteditable="true"]')
    )
      return
    // Keep OS/browser escape shortcuts available, while allowing individual modifier bindings.
    const modifier = ['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)
    if (event.key === 'Escape' || (!modifier && (event.metaKey || event.ctrlKey || event.altKey)))
      return
    if (keyboardManager.isBoundKey(event)) event.preventDefault()
  }

  const unsubscribe = useUIStore.subscribe(update)
  const observer = new MutationObserver((records) => {
    if (
      records.some(
        (record) =>
          record.type === 'attributes' ||
          [...record.addedNodes, ...record.removedNodes].some((node) => node.nodeType === 1),
      )
    ) {
      update()
    }
  })
  // Observe portal dialogs as well as panels inside the gameplay surface.
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['open', 'data-pad-result', 'data-gameplay-blocked', 'data-pad-capture'],
  })
  document.addEventListener('pointerlockchange', onLockChange)
  document.addEventListener('visibilitychange', update)
  window.addEventListener('click', requestLock)
  window.addEventListener('keydown', onKeyDown, true)
  window.addEventListener('keydown', suppressKeyDefault, true)
  window.addEventListener('keyup', suppressKeyDefault, true)
  const mouseEvents = ['mousedown', 'mouseup', 'auxclick', 'contextmenu'] as const
  for (const type of mouseEvents) window.addEventListener(type, suppressMouseDefault, true)
  update()

  return () => {
    unsubscribe()
    observer.disconnect()
    document.removeEventListener('pointerlockchange', onLockChange)
    document.removeEventListener('visibilitychange', update)
    window.removeEventListener('click', requestLock)
    window.removeEventListener('keydown', onKeyDown, true)
    window.removeEventListener('keydown', suppressKeyDefault, true)
    window.removeEventListener('keyup', suppressKeyDefault, true)
    for (const type of mouseEvents) window.removeEventListener(type, suppressMouseDefault, true)
    element.removeAttribute('data-gameplay-input')
    element.classList.remove('airdojo-gameplay-focus')
    if (document.pointerLockElement === element) document.exitPointerLock()
    keyboardManager.clear()
    requestGameplayRelease()
  }
}

export function useGameplayFocus(
  surface: RefObject<HTMLDivElement | null>,
  enabled: boolean,
): void {
  useEffect(() => {
    const element = surface.current
    if (!element || !enabled) return
    return installGameplayFocus(element)
  }, [surface, enabled])
}
