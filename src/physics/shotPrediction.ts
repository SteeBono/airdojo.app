import { ARENA, goalOpeningHalfWidth } from './arenaGeometry'

export interface PredictedGoal {
  outcome: 'Goal' | 'Own Goal'
  seconds: number
  /** Ball center projected onto the goal mouth, in native Z-up UU. */
  point: readonly [number, number, number]
}

export interface ShotForecast {
  goal: PredictedGoal | null
  /** Speed at the end of the first simulated contact tick, before any later bounces. */
  postTouchSpeedUU: number | null
}

/** Track the first outward crossing, including shots already in flight.
 * RocketSim handles actual post, crossbar, ramp and corner collisions. */
export function goalCrossing(
  previousX: number,
  previousY: number,
  previousZ: number,
  x: number,
  y: number,
  z: number,
  radius: number,
  tick: number,
  rate: number,
): PredictedGoal | null {
  const threshold = ARENA.halfLength + radius
  if (Math.abs(y) <= threshold) return null
  const side = Math.sign(y)
  if (side * previousY > threshold) return null
  const fraction = (side * threshold - previousY) / (y - previousY)
  const entryX = previousX + fraction * (x - previousX)
  const entryZ = previousZ + fraction * (z - previousZ)
  if (entryZ < 0 || entryZ > ARENA.goalHeight || Math.abs(entryX) > goalOpeningHalfWidth(entryZ))
    return null
  return {
    outcome: side > 0 ? 'Goal' : 'Own Goal',
    seconds: (tick - 1 + fraction) / rate,
    point: [entryX, side * ARENA.halfLength, entryZ],
  }
}

export function formatShotForecast(shot: ShotForecast, horizon: number): string {
  const outcome = shot.goal
    ? `${shot.goal.outcome} in ${shot.goal.seconds.toFixed(2)} s`
    : `No Goal within ${horizon} s`
  return shot.postTouchSpeedUU === null
    ? outcome
    : `${outcome} · after touch ${Math.round(shot.postTouchSpeedUU * 0.036)} km/h`
}
