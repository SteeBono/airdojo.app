/** Arena family selection for renderer, native collision registration and gameplay safety.
 * Change this switch and reload/rebuild for V1/V2 A/B; see arenaCollision.ts for V3 physics-only experiment. Never switch a live world. */
import { ARENA as ARENA_V1, buildArenaGeometry as buildV1 } from './arenaGeometryV1'
import { ARENA_V2, buildArenaGeometryV2, buildArenaFloorV2 } from './arenaGeometryV2'

export const USE_ARENA_V2: boolean = true
export const ARENA = USE_ARENA_V2 ? ARENA_V2 : { ...ARENA_V1, cornerExtent: ARENA_V1.cornerRadius }
export const buildArenaGeometry = USE_ARENA_V2 ? buildArenaGeometryV2 : buildV1
export const buildArenaVisualFloor = USE_ARENA_V2 ? buildArenaFloorV2 : null
