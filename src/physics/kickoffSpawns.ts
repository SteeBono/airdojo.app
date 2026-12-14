import { KICKOFF_DISTANCE_UU } from './kickoffExercise'

// RocketSim SOCCAR blue-team spawn coordinates, in UU, and yaw radians.
// Keep the previous straight training distance as a separate benchmark.
export const KICKOFF_SPAWNS = [
  {
    id: 'diagonal-left',
    label: 'Diagonal Left',
    x: -2048,
    y: -2560,
    yaw: Math.PI / 4,
  },
  {
    id: 'diagonal-right',
    label: 'Diagonal Right',
    x: 2048,
    y: -2560,
    yaw: (3 * Math.PI) / 4,
  },
  {
    id: 'back-left',
    label: 'Back Left',
    x: -256,
    y: -3840,
    yaw: Math.PI / 2,
  },
  {
    id: 'back-right',
    label: 'Back Right',
    x: 256,
    y: -3840,
    yaw: Math.PI / 2,
  },
  {
    id: 'back-center',
    label: 'Back Center',
    x: 0,
    y: -4608,
    yaw: Math.PI / 2,
  },
  {
    id: 'straight-training',
    label: 'Straight Training',
    x: 0,
    y: -KICKOFF_DISTANCE_UU,
    yaw: Math.PI / 2,
  },
] as const

export type KickoffSpawnId = (typeof KICKOFF_SPAWNS)[number]['id']
export const getKickoffSpawn = (id: KickoffSpawnId) =>
  KICKOFF_SPAWNS.find((spawn) => spawn.id === id)!
