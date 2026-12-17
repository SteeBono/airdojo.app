export type Direction = 'up' | 'down' | 'left' | 'right'

/** Pure spatial navigation: prioritize the nearest control in the same row/column. */
export function directionalTarget<T>(
  origin: { x: number; y: number },
  items: { item: T; x: number; y: number }[],
  direction: Direction,
): T | undefined {
  const horizontal = direction === 'left' || direction === 'right'
  const sign = direction === 'left' || direction === 'up' ? -1 : 1
  let best: T | undefined
  let score = Infinity
  for (const candidate of items) {
    const dx = candidate.x - origin.x,
      dy = candidate.y - origin.y
    const primary = (horizontal ? dx : dy) * sign
    const cross = Math.abs(horizontal ? dy : dx)
    if (primary < 2) continue
    const cost = primary + cross * 3 + (cross > primary ? 100 : 0)
    if (cost < score) {
      score = cost
      best = candidate.item
    }
  }
  return best
}

/** Hysteresis prevents noise near the stick threshold from repeatedly entering a direction. */
export function stickDirection(
  x: number,
  y: number,
  previous: Direction | null = null,
): Direction | null {
  const threshold = previous ? 0.45 : 0.6
  if (Math.max(Math.abs(x), Math.abs(y)) < threshold) return null
  return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'up' : 'down'
}

/** Settings are a vertical form: never skip a nearer row because its control is wider.
 * Within the nearest row, retain the closest horizontal column (e.g. binding cells).
 */
export function verticalRowTarget<T>(
  origin: { x: number; top: number; bottom: number },
  items: { item: T; x: number; top: number; bottom: number }[],
  direction: 'up' | 'down',
): T | undefined {
  let best: T | undefined
  let nearestGap = Infinity
  let nearestColumn = Infinity
  for (const candidate of items) {
    // Overlapping controls belong to the same visual row.
    const gap = direction === 'down' ? candidate.top - origin.bottom : origin.top - candidate.bottom
    if (gap < -1) continue
    const column = Math.abs(candidate.x - origin.x)
    if (gap < nearestGap - 1 || (Math.abs(gap - nearestGap) <= 1 && column < nearestColumn)) {
      best = candidate.item
      nearestGap = gap
      nearestColumn = column
    }
  }
  return best
}
