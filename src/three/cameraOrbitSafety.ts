/** Shared final arena camera bounds. They are safety guards, not calibrated
 * reference-game behaviour; custom maps without a ball are unaffected. */
export function arenaCameraHeight(carY: number, height: number, uuToScene: number) {
  return Math.max(height, 10 * uuToScene - carY)
}

export function arenaCameraPitch(pitch: number) {
  const limit = (89 * Math.PI) / 180
  return Math.min(limit, Math.max(-limit, pitch))
}
