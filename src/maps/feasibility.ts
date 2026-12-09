// Reject geometrically infeasible generated courses without treating difficulty as impossibility.

import { Vector3 } from 'three'
import { angleBetweenAxesDeg } from '@/engine/orientation'
import { nativeRotationToRocketSimRotMat } from './componentTransform'
import type { NativeMapDefinitionV1, TriggerVolumeComponent } from './types'

export const CAR_MAX_SPEED_UU_PER_SEC = 2300
export const CAR_MAX_ANG_SPEED_RAD_PER_SEC = 5.5

export interface FeasibilityIssue {
  checkpointOrderA: number
  checkpointOrderB: number
  distanceUU: number
  requiredTurnDeg: number
  maxAchievableTurnDeg: number
}

export interface FeasibilityResult {
  feasible: boolean
  issues: FeasibilityIssue[]
}

function asTriggerVolume(map: NativeMapDefinitionV1, componentId: string): TriggerVolumeComponent {
  const component = map.components.find((c) => c.id === componentId)
  if (!component || component.type !== 'trigger-volume') {
    throw new Error(
      `checkCourseFeasibility: checkpoint trigger "${componentId}" not found or not a trigger-volume`,
    )
  }
  return component
}

export function checkCourseFeasibility(map: NativeMapDefinitionV1): FeasibilityResult {
  const orderedCheckpoints = [...map.checkpoints].sort((a, b) => a.order - b.order)
  const issues: FeasibilityIssue[] = []

  for (let i = 0; i < orderedCheckpoints.length - 1; i++) {
    const a = orderedCheckpoints[i]!
    const b = orderedCheckpoints[i + 1]!
    const triggerA = asTriggerVolume(map, a.triggerComponentId)
    const triggerB = asTriggerVolume(map, b.triggerComponentId)

    const posA = triggerA.transform.position
    const posB = triggerB.transform.position
    const distanceUU = Math.hypot(posB[0] - posA[0], posB[1] - posA[1], posB[2] - posA[2])

    const rotMatA = nativeRotationToRocketSimRotMat(triggerA.transform.rotation)
    const rotMatB = nativeRotationToRocketSimRotMat(triggerB.transform.rotation)
    const forwardA = new Vector3(rotMatA.forward.x, rotMatA.forward.y, rotMatA.forward.z)
    const forwardB = new Vector3(rotMatB.forward.x, rotMatB.forward.y, rotMatB.forward.z)
    const requiredTurnDeg = angleBetweenAxesDeg(forwardA, forwardB)

    const minTravelTimeSec = distanceUU / CAR_MAX_SPEED_UU_PER_SEC
    const maxAchievableTurnDeg = CAR_MAX_ANG_SPEED_RAD_PER_SEC * minTravelTimeSec * (180 / Math.PI)

    if (requiredTurnDeg > maxAchievableTurnDeg) {
      issues.push({
        checkpointOrderA: a.order,
        checkpointOrderB: b.order,
        distanceUU,
        requiredTurnDeg,
        maxAchievableTurnDeg,
      })
    }
  }

  return { feasible: issues.length === 0, issues }
}
