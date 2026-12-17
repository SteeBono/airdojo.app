/** Snap to the slider grid before clamping, without accumulating floating-point error. */
export function stepSliderValue(
  value: number,
  min: number,
  max: number,
  step: number,
  direction: -1 | 1,
): number {
  const next = min + (Math.round((value - min) / step) + direction) * step
  return Math.max(min, Math.min(max, Number(next.toFixed(10))))
}
