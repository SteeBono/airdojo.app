// Validate native map data before creating world geometry.

import {
  NATIVE_MAP_SCHEMA_VERSION,
  type CheckpointDefinition,
  type CompletionConfig,
  type FallDetection,
  type MoverKeyframe,
  type MovingObjectDefinition,
  type NativeMapComponent,
  type NativeMapDefinitionV1,
  type NativeMapMetadata,
  type NativeMapSettings,
  type Quat,
  type SpawnPoint,
  type Vec3,
  type WorldBoundsSettings,
} from './types'

export class NativeMapValidationError extends Error {
  readonly issues: readonly string[]

  constructor(issues: readonly string[]) {
    super(
      `Invalid native map definition (${issues.length} issue(s)):\n` +
        issues.map((i) => `- ${i}`).join('\n'),
    )
    this.name = 'NativeMapValidationError'
    this.issues = issues
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isVec3(value: unknown): value is Vec3 {
  return Array.isArray(value) && value.length === 3 && value.every(isFiniteNumber)
}

function isQuat(value: unknown): value is Quat {
  return Array.isArray(value) && value.length === 4 && value.every(isFiniteNumber)
}

/** Collects validation issues with a dotted/bracketed path prefix (e.g. "components[2].majorRadius"). */
class IssueCollector {
  private readonly issues: string[] = []

  fail(path: string, message: string): void {
    this.issues.push(`${path}: ${message}`)
  }

  get all(): readonly string[] {
    return this.issues
  }
}

function validateMetadata(
  value: unknown,
  path: string,
  out: IssueCollector,
): value is NativeMapMetadata {
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object')
    return false
  }
  if (!isNonEmptyString(value.id)) out.fail(`${path}.id`, 'must be a non-empty string')
  if (!isNonEmptyString(value.name)) out.fail(`${path}.name`, 'must be a non-empty string')
  if (!isNonEmptyString(value.createdAt) || Number.isNaN(Date.parse(value.createdAt))) {
    out.fail(`${path}.createdAt`, 'must be an ISO 8601 date string')
  }
  if (value.author !== undefined && typeof value.author !== 'string') {
    out.fail(`${path}.author`, 'must be a string if present')
  }
  if (value.description !== undefined && typeof value.description !== 'string') {
    out.fail(`${path}.description`, 'must be a string if present')
  }
  if (
    value.tags !== undefined &&
    (!Array.isArray(value.tags) || !value.tags.every((t) => typeof t === 'string'))
  ) {
    out.fail(`${path}.tags`, 'must be an array of strings if present')
  }
  return true
}

function validateFallDetection(
  value: unknown,
  path: string,
  out: IssueCollector,
): value is FallDetection {
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object')
    return false
  }
  if (value.kind === 'z-threshold') {
    if (!isFiniteNumber(value.z)) out.fail(`${path}.z`, 'must be a finite number')
  } else if (value.kind === 'hazard-volume') {
    if (!isNonEmptyString(value.triggerComponentId)) {
      out.fail(`${path}.triggerComponentId`, 'must be a non-empty string')
    }
  } else {
    out.fail(`${path}.kind`, "must be 'z-threshold' or 'hazard-volume'")
  }
  return true
}

function validateWorldBounds(
  value: unknown,
  path: string,
  out: IssueCollector,
): value is WorldBoundsSettings {
  if (value === undefined) return true
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object if present')
    return false
  }
  if (typeof value.useCustomBroadphase !== 'boolean') {
    out.fail(`${path}.useCustomBroadphase`, 'must be a boolean')
  }
  if (!isVec3(value.min)) out.fail(`${path}.min`, 'must be a [x, y, z] tuple of finite numbers')
  if (!isVec3(value.max)) out.fail(`${path}.max`, 'must be a [x, y, z] tuple of finite numbers')
  if (
    isVec3(value.min) &&
    isVec3(value.max) &&
    (value.min[0] >= value.max[0] || value.min[1] >= value.max[1] || value.min[2] >= value.max[2])
  ) {
    out.fail(path, 'min must be strictly less than max on every axis')
  }
  if (typeof value.includeDefaultWalls !== 'boolean') {
    out.fail(`${path}.includeDefaultWalls`, 'must be a boolean')
  }
  if (!isFiniteNumber(value.wallExtentX) || value.wallExtentX <= 0) {
    out.fail(`${path}.wallExtentX`, 'must be a positive finite number')
  }
  if (!isFiniteNumber(value.wallHeight) || value.wallHeight <= 0) {
    out.fail(`${path}.wallHeight`, 'must be a positive finite number')
  }
  return true
}

function validateSettings(
  value: unknown,
  path: string,
  out: IssueCollector,
): value is NativeMapSettings {
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object')
    return false
  }
  if (!isPlainObject(value.gravity) || !isFiniteNumber(value.gravity.z)) {
    out.fail(`${path}.gravity.z`, 'must be a finite number')
  }
  if (!isPlainObject(value.boost) || typeof value.boost.unlimited !== 'boolean') {
    out.fail(`${path}.boost.unlimited`, 'must be a boolean')
  } else if (
    value.boost.startingAmount !== undefined &&
    !isFiniteNumber(value.boost.startingAmount)
  ) {
    out.fail(`${path}.boost.startingAmount`, 'must be a finite number if present')
  }
  if (
    !isPlainObject(value.respawn) ||
    (value.respawn.mode !== 'last-checkpoint' && value.respawn.mode !== 'spawn')
  ) {
    out.fail(`${path}.respawn.mode`, "must be 'last-checkpoint' or 'spawn'")
  } else if (!isFiniteNumber(value.respawn.clearanceUU)) {
    out.fail(`${path}.respawn.clearanceUU`, 'must be a finite number')
  }
  if (
    isPlainObject(value.respawn) &&
    value.respawn.platformRecovery !== undefined &&
    typeof value.respawn.platformRecovery !== 'boolean'
  ) {
    out.fail(`${path}.respawn.platformRecovery`, 'must be a boolean if present')
  }
  validateFallDetection(value.fallDetection, `${path}.fallDetection`, out)
  if (value.orientationTolerance !== undefined) {
    if (
      !isPlainObject(value.orientationTolerance) ||
      !isFiniteNumber(value.orientationTolerance.defaultDeg)
    ) {
      out.fail(`${path}.orientationTolerance.defaultDeg`, 'must be a finite number if present')
    }
  }
  validateWorldBounds(value.worldBounds, `${path}.worldBounds`, out)
  return true
}

function validateSpawnPoint(
  value: unknown,
  path: string,
  out: IssueCollector,
): value is SpawnPoint {
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object')
    return false
  }
  if (!isNonEmptyString(value.id)) out.fail(`${path}.id`, 'must be a non-empty string')
  if (!isVec3(value.position))
    out.fail(`${path}.position`, 'must be a [x, y, z] tuple of finite numbers')
  if (!isFiniteNumber(value.yawDeg)) out.fail(`${path}.yawDeg`, 'must be a finite number')
  if (value.platformComponentId !== undefined && !isNonEmptyString(value.platformComponentId)) {
    out.fail(`${path}.platformComponentId`, 'must be a non-empty string if present')
  }
  return true
}

const COMPONENT_TYPES = ['ring', 'platform', 'ramp', 'wall', 'obstacle', 'trigger-volume'] as const

function validateTransform(value: unknown, path: string, out: IssueCollector): void {
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object')
    return
  }
  if (!isVec3(value.position))
    out.fail(`${path}.position`, 'must be a [x, y, z] tuple of finite numbers')
  if (!isQuat(value.rotation))
    out.fail(`${path}.rotation`, 'must be a [x, y, z, w] tuple of finite numbers')
  if (value.scale !== undefined && !isVec3(value.scale)) {
    out.fail(`${path}.scale`, 'must be a [x, y, z] tuple of finite numbers if present')
  }
}

function validatePhysicalMaterial(value: unknown, path: string, out: IssueCollector): void {
  if (value === undefined) return
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object if present')
    return
  }
  if (value.friction !== undefined && !isFiniteNumber(value.friction)) {
    out.fail(`${path}.friction`, 'must be a finite number if present')
  }
  if (value.restitution !== undefined && !isFiniteNumber(value.restitution)) {
    out.fail(`${path}.restitution`, 'must be a finite number if present')
  }
}

function validateComponent(
  value: unknown,
  path: string,
  out: IssueCollector,
): value is NativeMapComponent {
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object')
    return false
  }
  if (!isNonEmptyString(value.id)) out.fail(`${path}.id`, 'must be a non-empty string')
  validateTransform(value.transform, `${path}.transform`, out)
  validatePhysicalMaterial(value.physicalMaterial, `${path}.physicalMaterial`, out)

  if (
    typeof value.type !== 'string' ||
    !COMPONENT_TYPES.includes(value.type as (typeof COMPONENT_TYPES)[number])
  ) {
    out.fail(`${path}.type`, `must be one of ${COMPONENT_TYPES.join(', ')}`)
    return false
  }

  switch (value.type) {
    case 'ring':
      if (!isFiniteNumber(value.majorRadius) || value.majorRadius <= 0) {
        out.fail(`${path}.majorRadius`, 'must be a positive finite number')
      }
      if (!isFiniteNumber(value.minorRadius) || value.minorRadius <= 0) {
        out.fail(`${path}.minorRadius`, 'must be a positive finite number')
      }
      break
    case 'platform':
    case 'wall':
      if (!isVec3(value.halfExtents))
        out.fail(`${path}.halfExtents`, 'must be a [x, y, z] tuple of finite numbers')
      break
    case 'ramp':
      if (!isVec3(value.halfExtents))
        out.fail(`${path}.halfExtents`, 'must be a [x, y, z] tuple of finite numbers')
      if (!isFiniteNumber(value.angleDeg)) out.fail(`${path}.angleDeg`, 'must be a finite number')
      break
    case 'obstacle':
      if (value.shape !== 'box' && value.shape !== 'sphere' && value.shape !== 'cylinder') {
        out.fail(`${path}.shape`, "must be 'box', 'sphere', or 'cylinder'")
      }
      if (!isVec3(value.dimensions))
        out.fail(`${path}.dimensions`, 'must be a [x, y, z] tuple of finite numbers')
      break
    case 'trigger-volume':
      if (value.shape !== 'box' && value.shape !== 'gate')
        out.fail(`${path}.shape`, "must be 'box' or 'gate'")
      if (!isVec3(value.halfExtents))
        out.fail(`${path}.halfExtents`, 'must be a [x, y, z] tuple of finite numbers')
      break
  }
  return true
}

function validateCheckpoint(
  value: unknown,
  path: string,
  componentIds: ReadonlySet<string>,
  triggerComponentIds: ReadonlySet<string>,
  ringComponentIds: ReadonlySet<string>,
  out: IssueCollector,
): value is CheckpointDefinition {
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object')
    return false
  }
  if (!isNonEmptyString(value.id)) out.fail(`${path}.id`, 'must be a non-empty string')
  if (!isFiniteNumber(value.order) || !Number.isInteger(value.order) || value.order < 1) {
    out.fail(`${path}.order`, 'must be a positive integer (course order, 1-based)')
  }
  if (!isNonEmptyString(value.triggerComponentId) || !componentIds.has(value.triggerComponentId)) {
    out.fail(`${path}.triggerComponentId`, 'must reference an existing component id')
  } else if (!triggerComponentIds.has(value.triggerComponentId)) {
    out.fail(`${path}.triggerComponentId`, "must reference a component of type 'trigger-volume'")
  }
  if (value.ringComponentId !== undefined) {
    if (!isNonEmptyString(value.ringComponentId) || !componentIds.has(value.ringComponentId)) {
      out.fail(`${path}.ringComponentId`, 'must reference an existing component id if present')
    } else if (!ringComponentIds.has(value.ringComponentId)) {
      out.fail(`${path}.ringComponentId`, "must reference a component of type 'ring' if present")
    }
  }
  if (value.respawnSpawnId !== undefined && !isNonEmptyString(value.respawnSpawnId)) {
    out.fail(`${path}.respawnSpawnId`, 'must be a non-empty string if present')
  }
  if (value.requiredOrientation !== undefined) {
    const ro = value.requiredOrientation
    if (
      !isPlainObject(ro) ||
      (ro.axis !== 'up' && ro.axis !== 'forward') ||
      (ro.toleranceDeg !== undefined && !isFiniteNumber(ro.toleranceDeg))
    ) {
      out.fail(
        `${path}.requiredOrientation`,
        "must be { axis: 'up'|'forward', toleranceDeg?: number } if present",
      )
    }
  }
  if (value.penalty !== undefined) {
    const p = value.penalty
    if (!isPlainObject(p) || p.kind !== 'time' || !isFiniteNumber(p.seconds) || p.seconds < 0) {
      out.fail(`${path}.penalty`, "must be { kind: 'time', seconds: number >= 0 } if present")
    }
  }
  return true
}

function validateKeyframe(
  value: unknown,
  path: string,
  out: IssueCollector,
): value is MoverKeyframe {
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object')
    return false
  }
  if (!isFiniteNumber(value.tSec) || value.tSec < 0)
    out.fail(`${path}.tSec`, 'must be a non-negative finite number')
  if (!isVec3(value.position))
    out.fail(`${path}.position`, 'must be a [x, y, z] tuple of finite numbers')
  if (!isQuat(value.rotation))
    out.fail(`${path}.rotation`, 'must be a [x, y, z, w] tuple of finite numbers')
  return true
}

function validateMovingObject(
  value: unknown,
  path: string,
  componentIds: ReadonlySet<string>,
  out: IssueCollector,
): value is MovingObjectDefinition {
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object')
    return false
  }
  if (!isNonEmptyString(value.id)) out.fail(`${path}.id`, 'must be a non-empty string')
  if (!isNonEmptyString(value.componentId) || !componentIds.has(value.componentId)) {
    out.fail(`${path}.componentId`, 'must reference an existing component id')
  }
  if (!Array.isArray(value.keyframes) || value.keyframes.length === 0) {
    out.fail(`${path}.keyframes`, 'must be a non-empty array')
  } else {
    value.keyframes.forEach((kf, i) => validateKeyframe(kf, `${path}.keyframes[${i}]`, out))
  }
  if (value.loop !== 'none' && value.loop !== 'loop' && value.loop !== 'ping-pong') {
    out.fail(`${path}.loop`, "must be 'none', 'loop', or 'ping-pong'")
  }
  return true
}

function validateCompletion(
  value: unknown,
  path: string,
  out: IssueCollector,
): value is CompletionConfig {
  if (!isPlainObject(value)) {
    out.fail(path, 'must be an object')
    return false
  }
  if (value.kind === 'all-checkpoints') return true
  if (value.kind === 'all-checkpoints-within-time') {
    if (!isFiniteNumber(value.parTimeSec) || value.parTimeSec <= 0) {
      out.fail(`${path}.parTimeSec`, 'must be a positive finite number')
    }
    return true
  }
  out.fail(`${path}.kind`, "must be 'all-checkpoints' or 'all-checkpoints-within-time'")
  return false
}

function findDuplicates(ids: readonly string[]): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const id of ids) {
    if (seen.has(id)) duplicates.add(id)
    seen.add(id)
  }
  return [...duplicates]
}

/**
 * Validates an unknown value as a NativeMapDefinitionV1, throwing NativeMapValidationError (with every
 * issue found, not just the first) if it doesn't conform. Returns the input, narrowed to the typed shape,
 * on success.
 */
export function validateNativeMapDefinition(data: unknown): NativeMapDefinitionV1 {
  const out = new IssueCollector()

  if (!isPlainObject(data)) {
    throw new NativeMapValidationError(['root: must be an object'])
  }
  if (data.schemaVersion !== NATIVE_MAP_SCHEMA_VERSION) {
    out.fail('schemaVersion', `must be ${NATIVE_MAP_SCHEMA_VERSION}`)
  }

  validateMetadata(data.metadata, 'metadata', out)
  validateSettings(data.settings, 'settings', out)

  if (!Array.isArray(data.spawnPoints) || data.spawnPoints.length === 0) {
    out.fail('spawnPoints', 'must be a non-empty array')
  } else {
    data.spawnPoints.forEach((sp, i) => validateSpawnPoint(sp, `spawnPoints[${i}]`, out))
    const dupes = findDuplicates(data.spawnPoints.filter(isPlainObject).map((sp) => String(sp.id)))
    if (dupes.length > 0) out.fail('spawnPoints', `duplicate id(s): ${dupes.join(', ')}`)
  }

  const components: unknown[] = Array.isArray(data.components) ? data.components : []
  if (!Array.isArray(data.components)) out.fail('components', 'must be an array')
  components.forEach((c, i) => validateComponent(c, `components[${i}]`, out))

  const plainComponents = components.filter(isPlainObject)
  const componentIds = new Set(plainComponents.map((c) => String(c.id)))
  const triggerComponentIds = new Set(
    plainComponents.filter((c) => c.type === 'trigger-volume').map((c) => String(c.id)),
  )
  const ringComponentIds = new Set(
    plainComponents.filter((c) => c.type === 'ring').map((c) => String(c.id)),
  )
  const plainSpawns = Array.isArray(data.spawnPoints) ? data.spawnPoints.filter(isPlainObject) : []
  const spawnById = new Map(plainSpawns.map((spawn) => [String(spawn.id), spawn]))
  const platformIds = new Set(
    plainComponents.filter((c) => c.type === 'platform').map((c) => String(c.id)),
  )
  const platformRecovery =
    isPlainObject(data.settings) &&
    isPlainObject(data.settings.respawn) &&
    data.settings.respawn.platformRecovery === true
  plainSpawns.forEach((spawn, i) => {
    if (
      spawn.platformComponentId !== undefined &&
      !platformIds.has(String(spawn.platformComponentId))
    ) {
      out.fail(`spawnPoints[${i}].platformComponentId`, 'must reference an existing platform')
    }
  })
  if (platformRecovery && !platformIds.has(String(plainSpawns[0]?.platformComponentId))) {
    out.fail(
      'spawnPoints[0].platformComponentId',
      'platform recovery requires a solid starting platform',
    )
  }
  const componentDupes = findDuplicates(plainComponents.map((c) => String(c.id)))
  if (componentDupes.length > 0)
    out.fail('components', `duplicate id(s): ${componentDupes.join(', ')}`)

  if (!Array.isArray(data.checkpoints)) {
    out.fail('checkpoints', 'must be an array')
  } else {
    data.checkpoints.forEach((cp, i) =>
      validateCheckpoint(
        cp,
        `checkpoints[${i}]`,
        componentIds,
        triggerComponentIds,
        ringComponentIds,
        out,
      ),
    )
    const plainCheckpoints = data.checkpoints.filter(isPlainObject)
    plainCheckpoints.forEach((checkpoint, i) => {
      if (checkpoint.respawnSpawnId === undefined) return
      const spawn = spawnById.get(String(checkpoint.respawnSpawnId))
      if (!spawn)
        out.fail(`checkpoints[${i}].respawnSpawnId`, 'must reference an existing spawn point')
      else if (platformRecovery && !platformIds.has(String(spawn.platformComponentId))) {
        out.fail(`checkpoints[${i}].respawnSpawnId`, 'must reference a spawn on a solid platform')
      }
    })
    const checkpointDupes = findDuplicates(plainCheckpoints.map((cp) => String(cp.id)))
    if (checkpointDupes.length > 0)
      out.fail('checkpoints', `duplicate id(s): ${checkpointDupes.join(', ')}`)

    const orders = plainCheckpoints
      .map((cp) => cp.order)
      .filter((o): o is number => isFiniteNumber(o) && Number.isInteger(o))
    const orderDupes = findDuplicates(orders.map(String))
    if (orderDupes.length > 0)
      out.fail('checkpoints', `duplicate order value(s): ${orderDupes.join(', ')}`)
    if (orders.length === plainCheckpoints.length && orderDupes.length === 0) {
      const sorted = [...orders].sort((a, b) => a - b)
      const expected = sorted.map((_, i) => i + 1)
      if (sorted.some((v, i) => v !== expected[i])) {
        out.fail(
          'checkpoints',
          `order values must form a contiguous 1..N sequence with no gaps (got: ${sorted.join(', ')})`,
        )
      }
    }
  }

  if (!Array.isArray(data.movingObjects)) {
    out.fail('movingObjects', 'must be an array')
  } else {
    data.movingObjects.forEach((mo, i) =>
      validateMovingObject(mo, `movingObjects[${i}]`, componentIds, out),
    )
  }

  validateCompletion(data.completion, 'completion', out)

  if (data.generation !== undefined) {
    const g = data.generation
    const generationMessage =
      'must be { seed: number, generatorVersion: string, params: Record<string, number> } if present'
    if (!isPlainObject(g)) {
      out.fail('generation', generationMessage)
    } else if (
      !isFiniteNumber(g.seed) ||
      !isNonEmptyString(g.generatorVersion) ||
      !isPlainObject(g.params)
    ) {
      out.fail('generation', generationMessage)
    } else if (!Object.values(g.params).every(isFiniteNumber)) {
      out.fail('generation.params', 'every value must be a finite number')
    }
  }

  if (out.all.length > 0) {
    throw new NativeMapValidationError(out.all)
  }

  return data as unknown as NativeMapDefinitionV1
}
