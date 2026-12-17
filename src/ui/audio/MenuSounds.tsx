import { useEffect } from 'react'
import { useUIStore } from '@/state/uiStore'
import { getMenuInput } from '@/ui/navigation/menuInput'
import { playMenuSound, type MenuSound } from './menuSound'

const CONTROL = 'button, a[href], select, input.game-slider, [role="button"]'

/** Delegated once for the whole game; never plays for vehicle inputs. */
export function MenuSounds({ gameplay }: { gameplay: boolean }) {
  useEffect(() => {
    let lastTarget: Element | null = null
    let lastTime = -Infinity
    const targetOf = (event: Event) => {
      if (!(event.target instanceof Element)) return null
      const target = event.target.closest(CONTROL)
      if (
        !target ||
        target.matches(':disabled, [aria-disabled="true"]') ||
        target.closest('[inert], [hidden]')
      )
        return null
      if (document.querySelector('[data-pad-capture="true"]')) return null
      if (!target.closest('[data-menu-navigation-root], dialog[open]')) return null
      if (
        gameplay &&
        !useUIStore.getState().isPauseMenuOpen &&
        !target.closest('[data-pad-result], dialog[open], [data-menu-sound-scope]')
      )
        return null
      return target
    }
    const navigate = (target: Element) => {
      if (target === lastTarget && performance.now() - lastTime < 250) return
      if (performance.now() - lastTime < 45) return
      lastTarget = target
      lastTime = performance.now()
      playMenuSound('navigate')
    }
    const onFocus = (event: FocusEvent) => {
      if (getMenuInput() === 'mouse') return
      const target = targetOf(event)
      if (target) navigate(target)
    }
    const onHover = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      const target = targetOf(event)
      if (target && !(event.relatedTarget instanceof Node && target.contains(event.relatedTarget)))
        navigate(target)
    }
    const onClick = (event: MouseEvent) => {
      const target = targetOf(event)
      if (!target) return
      const kind: MenuSound = target.matches(
        '[data-menu-back], [data-pause-back], [data-pad-cancel], [data-pad-resume]',
      )
        ? 'back'
        : 'confirm'
      playMenuSound(kind)
    }
    document.addEventListener('focusin', onFocus)
    document.addEventListener('pointerover', onHover)
    document.addEventListener('click', onClick, true)
    return () => {
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('pointerover', onHover)
      document.removeEventListener('click', onClick, true)
    }
  }, [gameplay])
  return null
}
