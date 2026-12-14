/** Gamepad response curves. Axis signs are already converted to engine convention. */
export type DeadzoneMode = 'axial' | 'radial'
export interface StickValue {
  x: number
  y: number
}
const clamp = (v: number, min: number, max: number) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : 0
export const unitButton = (v: number) => clamp(v, 0, 1)

export function applyStickResponse(
  raw: StickValue,
  deadzone: number,
  mode: DeadzoneMode = 'radial',
): StickValue {
  const x = clamp(raw.x, -1, 1),
    y = clamp(raw.y, -1, 1)
  const d = clamp(deadzone, 0, 0.99)
  if (mode === 'radial') {
    const length = Math.hypot(x, y)
    if (length <= d) return { x: 0, y: 0 }
    const magnitude = Math.min(1, (length - d) / (1 - d))
    return { x: (x / length) * magnitude, y: (y / length) * magnitude }
  }
  const axis = (v: number) => Math.sign(v) * Math.max(0, (Math.abs(v) - d) / (1 - d))
  return { x: axis(x), y: axis(y) }
}
