import { useEffect } from 'react'
import type { KeyboardAction } from './bindings'
import { keyboardBindingFromEvent, mouseBinding } from './keyboardBinding'

/** Capture mouse button chords individually and consume the entire click sequence. */
export function listenForKeyboardBinding(
  action: KeyboardAction,
  assign: (action: KeyboardAction, binding: string) => void,
  finish: (value: null) => void,
): () => void {
  let pendingButton: number | null = null
  let finishTimer: number | undefined
  let completed = false
  const consume = (event: Event) => {
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  const onKey = (event: KeyboardEvent) => {
    // OS/browser shortcuts (e.g. Alt+Tab) are not owned by the game.
    consume(event)
    if (event.repeat || completed) return
    if (event.key === 'Escape') {
      finish(null)
      return
    }
    const binding = keyboardBindingFromEvent(event)
    if (!binding) return
    completed = true
    assign(action, binding)
    finish(null)
  }
  const onDown = (event: MouseEvent) => {
    consume(event)
    if (pendingButton === null && !completed) pendingButton = event.button
  }
  const onUp = (event: MouseEvent) => {
    consume(event)
    if (completed || pendingButton !== event.button) return
    completed = true
    assign(action, mouseBinding(event.button))
    // Keep consuming contextmenu/auxclick/click until the mouseup's default sequence ends.
    finishTimer = window.setTimeout(() => finish(null), 0)
  }
  const cancel = () => finish(null)
  const mouseEvents = ['click', 'auxclick', 'contextmenu'] as const
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('mousedown', onDown, true)
  window.addEventListener('mouseup', onUp, true)
  for (const type of mouseEvents) window.addEventListener(type, consume, true)
  window.addEventListener('blur', cancel)
  return () => {
    window.clearTimeout(finishTimer)
    window.removeEventListener('keydown', onKey, true)
    window.removeEventListener('mousedown', onDown, true)
    window.removeEventListener('mouseup', onUp, true)
    for (const type of mouseEvents) window.removeEventListener(type, consume, true)
    window.removeEventListener('blur', cancel)
  }
}

export function useKeyboardBindingCapture(
  action: KeyboardAction | null,
  assign: (action: KeyboardAction, binding: string) => void,
  finish: (value: null) => void,
): void {
  useEffect(() => {
    if (!action) return
    return listenForKeyboardBinding(action, assign, finish)
  }, [action, assign, finish])
}
