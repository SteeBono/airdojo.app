import { directionalTarget, verticalRowTarget, type Direction } from './menuNavigation'

const selector = 'button, a[href], input:not([type="hidden"]), select, textarea, [data-pad-focus]'

export function controls(root: ParentNode): HTMLElement[] {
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

export function focus(el: HTMLElement) {
  document.documentElement.setAttribute('data-gamepad-navigation', 'true')
  el.focus({ preventScroll: true })
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

export function preferred(root: ParentNode, paused: boolean): HTMLElement | undefined {
  const items = controls(root)
  return (
    items.find((el) => el.hasAttribute('data-pad-cancel')) ??
    (paused ? items.find((el) => el.hasAttribute('data-pad-resume')) : undefined) ??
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

export function scroll(root: ParentNode, delta: number) {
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

function rowBounds(el: HTMLElement) {
  const row = el.closest('.game-setting-row, tr, .game-option-group, .game-speed-presets') ?? el
  const { top, bottom } = row.getBoundingClientRect()
  return { x: center(el).x, top, bottom }
}

/** Within settings, vertical movement follows the form rather than a diagonal distance. */
function moveSettingsRow(
  root: ParentNode,
  current: HTMLElement,
  direction: 'up' | 'down',
): boolean {
  const fields = root.querySelector<HTMLElement>('.game-settings-fields')
  const tabs = root.querySelector<HTMLElement>('.game-settings-tabs')
  if (!fields || !tabs) return false
  const items = controls(fields)
  if (tabs.contains(current) && direction === 'down' && items.length) {
    focus(items[0]!)
    return true
  }
  if (!fields.contains(current)) return false
  const target = verticalRowTarget(
    rowBounds(current),
    items.filter((el) => el !== current).map((el) => ({ item: el, ...rowBounds(el) })),
    direction,
  )
  if (target) focus(target)
  else if (direction === 'up') {
    const tab =
      controls(tabs).find((el) => el.getAttribute('aria-pressed') === 'true') ?? controls(tabs)[0]
    if (tab) focus(tab)
  } else scroll(root, 140)
  return true
}

export function move(root: ParentNode, direction: Direction, paused: boolean) {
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
  if ((direction === 'up' || direction === 'down') && moveSettingsRow(root, current, direction))
    return
  const target = directionalTarget(
    center(current),
    items.filter((el) => el !== current).map((el) => ({ item: el, ...center(el) })),
    direction,
  )
  if (target) focus(target)
  else if (direction === 'up' || direction === 'down') scroll(root, direction === 'up' ? -140 : 140)
}

export function cycleTabs(root: ParentNode, delta: number) {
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
