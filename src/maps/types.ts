// Map definitions are independent of Three.js and RocketSim. Positions and dimensions are in RocketSim units.

export type Vec3 = readonly [x: number, y: number, z: number]

/** x, y, z, w — AirDojo/Three.js quaternion convention throughout (see src/engine/types.ts's Orientation). */
export type Quat = readonly [x: number, y: number, z: number, w: number]

export interface NativeMapMetadata {
  id: string
  name: string
  author?: string
  description?: string
  /** ISO 8601. */
  createdAt: string
  tags?: string[]

  attribution?: {
    inspiredBy?: string
    sourceMapAuthor?: string
    note?: string
  }
}

export type FallDetection =
  | { kind: 'z-threshold'; z: number }
  | {
      kind: 'hazard-volume'
      triggerComponentId: string
    }

export interface WorldBoundsSettings {
  useCustomBroadphase: boolean
  /** uu — only consulted when useCustomBroadphase is true. */
  min: Vec3
  /** uu — only consulted when useCustomBroadphase is true. */
  max: Vec3
  /**
   * This project's own VOID-arena boundary walls/ceiling (not a RocketSim limit — see
   * `scripts/physics/common/PhysicsWorldSetup.h`'s `ARENA_EXTENT_X`/`ARENA_HEIGHT`). A large course
   * typically authors its own floor/wall/boundary geometry via native map components instead, so set
   * this false to avoid boxing it inside the old default extent.
   */
  includeDefaultWalls: boolean
  /** uu — only consulted when includeDefaultWalls is true. */
  wallExtentX: number
  /** uu — only consulted when includeDefaultWalls is true. */
  wallHeight: number
}

export interface NativeMapSettings {
  gravity: { z: number }
  boost: {
    unlimited: boolean
    startingAmount?: number
  }
  respawn: {
    mode: 'last-checkpoint' | 'spawn'
    clearanceUU: number
    /** Opt-in to safe platform respawns, floor-based recovery and first-ring timing. */
    platformRecovery?: boolean
  }
  fallDetection: FallDetection
  /** Default checkpoint-orientation tolerance for any checkpoint not overriding it (degrees). */
  orientationTolerance?: { defaultDeg: number }
  worldBounds?: WorldBoundsSettings
}

export interface SpawnPoint {
  id: string
  position: Vec3
  yawDeg: number
  /** Optional solid, level platform supporting this spawn point. */
  platformComponentId?: string
}

export interface PhysicalMaterialOverride {
  friction?: number
  restitution?: number
}

export interface NativeComponentBase {
  id: string
  transform: {
    position: Vec3
    rotation: Quat
    scale?: Vec3
  }
  physicalMaterial?: PhysicalMaterialOverride
}

export interface RingComponent extends NativeComponentBase {
  type: 'ring'
  majorRadius: number
  minorRadius: number
}

export interface PlatformComponent extends NativeComponentBase {
  type: 'platform'
  halfExtents: Vec3
}

export interface RampComponent extends NativeComponentBase {
  type: 'ramp'
  halfExtents: Vec3
  angleDeg: number
}

export interface WallComponent extends NativeComponentBase {
  type: 'wall'
  halfExtents: Vec3
}

export type ObstacleShape = 'box' | 'sphere' | 'cylinder'

export interface ObstacleComponent extends NativeComponentBase {
  type: 'obstacle'
  shape: ObstacleShape
  dimensions: Vec3
}

export type TriggerVolumeShape = 'box' | 'gate'

export interface TriggerVolumeComponent extends NativeComponentBase {
  type: 'trigger-volume'
  shape: TriggerVolumeShape
  halfExtents: Vec3
}

export type NativeMapComponent =
  | RingComponent
  | PlatformComponent
  | RampComponent
  | WallComponent
  | ObstacleComponent
  | TriggerVolumeComponent

export interface RequiredOrientation {
  axis: 'up' | 'forward'
  /** Falls back to `settings.orientationTolerance.defaultDeg`, then `DEFAULT_ANGULAR_TOLERANCE_DEG`
   * (engine/conventions.ts) if omitted here. */
  toleranceDeg?: number
}

export interface CheckpointPenalty {
  kind: 'time'
  seconds: number
}

export interface CheckpointDefinition {
  id: string
  /** Explicit, author-declared course order — never inferred from array position or trigger-volume enumeration. */
  order: number
  triggerComponentId: string
  /** Optional cosmetic ring paired to this checkpoint (visual only — the trigger volume drives gameplay). */
  ringComponentId?: string
  /** Safe respawn point unlocked after crossing this ring. */
  respawnSpawnId?: string
  requiredOrientation?: RequiredOrientation
  penalty?: CheckpointPenalty
}

export type MoverLoopMode = 'none' | 'loop' | 'ping-pong'

export interface MoverKeyframe {
  tSec: number
  position: Vec3
  rotation: Quat
}

export interface MovingObjectDefinition {
  id: string
  componentId: string
  keyframes: MoverKeyframe[]
  loop: MoverLoopMode
}

export type CompletionConfig =
  | { kind: 'all-checkpoints' }
  | {
      kind: 'all-checkpoints-within-time'
      parTimeSec: number
    }

export interface GenerationInfo {
  seed: number
  generatorVersion: string
  params: Record<string, number>
}

export const NATIVE_MAP_SCHEMA_VERSION = 1

export interface NativeMapDefinitionV1 {
  schemaVersion: typeof NATIVE_MAP_SCHEMA_VERSION
  metadata: NativeMapMetadata
  settings: NativeMapSettings
  spawnPoints: SpawnPoint[]
  components: NativeMapComponent[]
  checkpoints: CheckpointDefinition[]
  movingObjects: MovingObjectDefinition[]
  completion: CompletionConfig
  generation?: GenerationInfo
}
