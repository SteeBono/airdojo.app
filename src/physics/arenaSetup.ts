import type { RespawnSpec } from '@/vehicle/PhysicsVehicleController'
import type { ArenaSetup } from './arenaDrills'
import {
  OCTANE_REST_HEIGHT_SCENE,
  UU_TO_SCENE as u,
  type AirDojoRigidBodyState,
} from './coordinates'

function sceneVector([x, y, z]: ArenaSetup['ball']): [number, number, number] {
  return [x * u, z * u, -y * u]
}

export function arenaSetup({ car: [x, y], aim, ball, velocity }: ArenaSetup): {
  spawn: RespawnSpec
  feed: AirDojoRigidBodyState
} {
  const halfYaw = (Math.atan2(aim[1] - y, aim[0] - x) - Math.PI / 2) / 2
  return {
    spawn: {
      position: [x * u, OCTANE_REST_HEIGHT_SCENE, -y * u],
      orientation: { quaternion: [0, Math.sin(halfYaw), 0, Math.cos(halfYaw)] },
      boostAmount: 100,
    },
    feed: {
      position: sceneVector(ball),
      orientation: { quaternion: [0, 0, 0, 1] },
      linearVelocity: sceneVector(velocity),
      angularVelocity: [0, 0, 0],
    },
  }
}
