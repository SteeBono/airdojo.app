import { lazy } from 'react'
import type { ComponentType } from 'react'
import type { PracticeMode } from '../practiceModes'
import type { SessionEntryProps } from './sessionPresentation'

const SpatialSession = lazy(() =>
  import('../modes/spatial/SpatialSession').then((module) => ({ default: module.SpatialSession })),
)
const DodgeSession = lazy(() =>
  import('../modes/dodge/DodgeSession').then((module) => ({ default: module.DodgeSession })),
)
const ArenaSession = lazy(() =>
  import('../modes/arena/ArenaSession').then((module) => ({ default: module.ArenaSession })),
)
const AirRollSession = lazy(() =>
  import('../modes/air-roll/AirRollSession').then((module) => ({ default: module.AirRollSession })),
)
const RingsSession = lazy(() =>
  import('../modes/rings/RingsSession').then((module) => ({ default: module.RingsSession })),
)
const KickoffSession = lazy(() =>
  import('../modes/kickoff/KickoffSession').then((module) => ({ default: module.KickoffSession })),
)
const HalfFlipSession = lazy(() =>
  import('../modes/flips/FlipSessions').then((module) => ({ default: module.HalfFlipSession })),
)
const SpeedFlipSession = lazy(() =>
  import('../modes/flips/FlipSessions').then((module) => ({ default: module.SpeedFlipSession })),
)
const DiagonalFlipSession = lazy(() =>
  import('../modes/flips/FlipSessions').then((module) => ({ default: module.DiagonalFlipSession })),
)

export const PRACTICE_SESSIONS = {
  spatial: SpatialSession,
  dodge: DodgeSession,
  arena: ArenaSession,
  'air-roll': AirRollSession,
  'native-course': RingsSession,
  kickoff: KickoffSession,
  'half-flip': HalfFlipSession,
  'speed-flip': SpeedFlipSession,
  'diagonal-flip': DiagonalFlipSession,
} satisfies Record<PracticeMode, ComponentType<SessionEntryProps>>
