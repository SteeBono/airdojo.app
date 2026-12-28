import { UU_TO_SCENE as u, type AirDojoRigidBodyState } from './coordinates'
import type { GoalClip } from './goalReplay'

/** Launch towards midfield even if the car has already crossed the line.
 * Attenuate the impulse on long shots. */
export function goalBlast(
  car: AirDojoRigidBodyState,
  goal: Pick<GoalClip, 'origin' | 'outcome'>,
): AirDojoRigidBodyState {
  const side = goal.outcome === 'Goal' ? 1 : -1
  const dx = car.position[0] - goal.origin[0]
  const dz = car.position[2] - goal.origin[2]
  const distance = Math.hypot(dx, dz, car.position[1] - goal.origin[1])
  const strength = 1 / (1 + (Math.max(0, distance - 900 * u) / (2350 * u)) ** 2)
  const lateral = Math.max(-1, Math.min(1, dx / (700 * u)))
  return {
    position: car.position,
    orientation: car.orientation,
    linearVelocity: [
      car.linearVelocity[0] * (1 - strength) + lateral * 620 * u * strength,
      car.linearVelocity[1] * (1 - strength) + 840 * u * strength,
      car.linearVelocity[2] * (1 - strength) + side * 1850 * u * strength,
    ],
    angularVelocity: [
      car.angularVelocity[0] * (1 - strength) + side * 3.8 * strength,
      car.angularVelocity[1] * (1 - strength) + lateral * 1.4 * strength,
      car.angularVelocity[2] * (1 - strength) + 2.9 * strength,
    ],
  }
}
