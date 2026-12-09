export type ControllerType = 'playstation' | 'xbox' | 'nintendo' | 'generic'

export function getControllerType(id: string | null): ControllerType {
  const value = (id ?? '').toLowerCase()

  if (/playstation|dualshock|dualsense|sony|054c/.test(value)) {
    return 'playstation'
  }

  if (/xbox|xinput|microsoft|045e/.test(value)) {
    return 'xbox'
  }

  if (/nintendo|switch|057e/.test(value)) {
    return 'nintendo'
  }

  return 'generic'
}