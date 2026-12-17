/** Legacy key names remain valid; new keyboard assignments use physical codes. */
export function keyboardBindingFromEvent(event: KeyboardEvent): string | null {
  if (event.key === 'Escape' || event.key === 'Unidentified' || event.isComposing) return null
  return event.code && event.code !== 'Unidentified' ? `Code:${event.code}` : event.key
}

export function mouseBinding(button: number): string {
  return `Mouse${button}`
}

export function isValidKeyboardBinding(value: string): boolean {
  if (!value || value === 'Escape' || value === 'Code:Escape' || value === 'Unidentified')
    return false
  if (value.startsWith('Mouse')) return /^Mouse\d+$/.test(value)
  if (value.startsWith('Code:')) return /^Code:[A-Za-z0-9]+$/.test(value)
  return true
}

export function bindingMatches(binding: string, key: string, code: string): boolean {
  if (binding.startsWith('Code:')) return binding === `Code:${code}`
  if (key.length === 1 && binding.length === 1) return key.toLowerCase() === binding.toLowerCase()
  return key === binding
}

export function formatKeyboardBinding(binding: string): string {
  const mouseLabels: Record<string, string> = {
    Mouse0: 'Left Mouse',
    Mouse1: 'Middle Mouse',
    Mouse2: 'Right Mouse',
    Mouse3: 'Mouse 4 (Back)',
    Mouse4: 'Mouse 5 (Forward)',
  }
  const mouseLabel = mouseLabels[binding]
  if (typeof mouseLabel === 'string') return mouseLabel
  if (/^Mouse\d+$/.test(binding)) return `Mouse ${Number(binding.slice(5)) + 1}`
  const key = binding.replace(/^Code:/, '')
  if (key === ' ' || key === 'Space') return 'Space'
  if (/^Key[A-Z]$/.test(key)) return key.slice(3)
  if (/^Digit[0-9]$/.test(key)) return key.slice(5)
  return key.length === 1 ? key.toUpperCase() : key.replace(/([a-z])(Left|Right)$/, '$1 $2')
}
