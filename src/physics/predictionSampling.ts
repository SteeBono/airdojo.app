/** All three forecasts retain the seed and one point every four 120 Hz ticks. */
export function predictionPoints(seconds: number) {
  if (!Number.isInteger(seconds * 2) || seconds < 1 || seconds > 3)
    throw new Error('Invalid prediction duration')
  return 1 + seconds * 30
}
