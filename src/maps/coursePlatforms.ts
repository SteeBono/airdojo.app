import type {
  NativeMapDefinitionV1,
  PlatformComponent,
  RingComponent,
  SpawnPoint,
  Vec3,
} from './types'

/** A level Octane settles at about 17uu above a solid surface. 20uu leaves a small settling margin. */
export const PLATFORM_SPAWN_CLEARANCE_UU = 20
const START_HALF_EXTENTS: Vec3 = [600, 400, 50]
const RECOVERY_HALF_EXTENTS: Vec3 = [400, 300, 50]
const PLATFORM_PREFIX = 'course-platform-'

export function recoveryPlatformInterval(difficulty: number): number {
  return difficulty < 0.34 ? 3 : difficulty < 0.67 ? 5 : difficulty < 0.9 ? 10 : 0
}

/** Quaternion is a pure yaw about RocketSim's Z axis. */
function platformYaw(platform: PlatformComponent): number {
  const [, , z, w] = platform.transform.rotation
  return 2 * Math.atan2(z, w)
}

function localPoint(platform: PlatformComponent, point: Vec3): Vec3 {
  const [x, y, z] = platform.transform.position
  const yaw = platformYaw(platform)
  const dx = point[0] - x
  const dy = point[1] - y
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return [c * dx + s * dy, -s * dx + c * dy, point[2] - z]
}

function distanceToPlatform(platform: PlatformComponent, point: Vec3): number {
  const [x, y, z] = localPoint(platform, point)
  const [hx, hy, hz] = platform.halfExtents
  return Math.hypot(
    Math.max(0, Math.abs(x) - hx),
    Math.max(0, Math.abs(y) - hy),
    Math.max(0, Math.abs(z) - hz),
  )
}

/** Conservative segment vs expanded box test: leave room for the car along the ring centerline. */
function intersectsRoute(platform: PlatformComponent, a: Vec3, b: Vec3): boolean {
  const start = localPoint(platform, a)
  const end = localPoint(platform, b)
  let enter = 0
  let exit = 1
  for (const axis of [0, 1, 2] as const) {
    const bound = platform.halfExtents[axis] + 90
    const delta = end[axis] - start[axis]
    if (Math.abs(delta) < 1e-8) {
      if (Math.abs(start[axis]) > bound) return false
      continue
    }
    const t1 = (-bound - start[axis]) / delta
    const t2 = (bound - start[axis]) / delta
    enter = Math.max(enter, Math.min(t1, t2))
    exit = Math.min(exit, Math.max(t1, t2))
    if (enter > exit) return false
  }
  return true
}

function platformsMayOverlap(a: PlatformComponent, b: PlatformComponent): boolean {
  const [ax, ay, az] = a.transform.position
  const [bx, by, bz] = b.transform.position
  if (Math.abs(az - bz) > a.halfExtents[2] + b.halfExtents[2] + 50) return false
  return (
    Math.hypot(ax - bx, ay - by) <
    Math.hypot(a.halfExtents[0], a.halfExtents[1]) +
      Math.hypot(b.halfExtents[0], b.halfExtents[1]) +
      50
  )
}

function heading(from: Vec3, to: Vec3, fallback: number): number {
  const dx = to[0] - from[0]
  const dy = to[1] - from[1]
  return Math.hypot(dx, dy) > 1e-6 ? Math.atan2(dy, dx) : fallback
}

function createPlatform(
  id: string,
  x: number,
  y: number,
  top: number,
  yaw: number,
  halfExtents: Vec3,
): PlatformComponent {
  return {
    id: `${PLATFORM_PREFIX}${id}`,
    type: 'platform',
    transform: {
      position: [x, y, top - halfExtents[2]],
      rotation: [0, 0, Math.sin(yaw / 2), Math.cos(yaw / 2)],
    },
    halfExtents,
    physicalMaterial: { friction: 0.6, restitution: 0 },
  }
}

function createSpawn(id: string, platform: PlatformComponent): SpawnPoint {
  const [x, y, z] = platform.transform.position
  const yaw = platformYaw(platform)
  const setback = platform.halfExtents[0] - 200
  return {
    id,
    position: [
      x - setback * Math.cos(yaw),
      y - setback * Math.sin(yaw),
      z + platform.halfExtents[2] + PLATFORM_SPAWN_CLEARANCE_UU,
    ],
    yawDeg: (yaw * 180) / Math.PI,
    platformComponentId: platform.id,
  }
}

/** Returns the highest horizontal platform surface under a physics-native point, or the arena floor.
 * Only level, static platform boxes are supported; sloped/moving geometry is intentionally excluded. */
export function platformSurfaceZUU(platforms: readonly PlatformComponent[], point: Vec3): number {
  let surface = 0
  for (const platform of platforms) {
    const [qx, qy] = platform.transform.rotation
    if (Math.abs(qx) > 1e-6 || Math.abs(qy) > 1e-6) continue
    const [x, y] = localPoint(platform, point)
    const [hx, hy, hz] = platform.halfExtents
    const top = platform.transform.position[2] + hz
    if (Math.abs(x) <= hx && Math.abs(y) <= hy && top <= point[2] + 5)
      surface = Math.max(surface, top)
  }
  return surface
}

/** Adds deterministic physical launch/recovery platforms without changing the existing ring layout.
 * A recovery slot is skipped if no candidate can clear the rings, route and existing platforms.
 * The starting platform is mandatory. Calling this twice on the same map is a no-op. */
export function withCoursePlatforms(
  map: NativeMapDefinitionV1,
  interval: number,
): NativeMapDefinitionV1 {
  if (map.settings.respawn.platformRecovery) return map
  const initial = map.spawnPoints[0]!
  const ordered = [...map.checkpoints].sort((a, b) => a.order - b.order)
  const componentById = new Map(map.components.map((component) => [component.id, component]))
  const centers = ordered.map(
    (checkpoint) => componentById.get(checkpoint.triggerComponentId)!.transform.position,
  )
  const rings = map.components.filter(
    (component): component is RingComponent => component.type === 'ring',
  )
  const platforms = map.components.filter(
    (component): component is PlatformComponent => component.type === 'platform',
  )
  const added: PlatformComponent[] = []
  const spawns: SpawnPoint[] = []
  const respawnByOrder = new Map<number, string>()
  const first = centers[0] ?? initial.position
  const initialYaw = heading(initial.position, first, (initial.yawDeg * Math.PI) / 180)
  const startTop = Math.max(120, initial.position[2])

  function isClear(platform: PlatformComponent): boolean {
    if (platform.transform.position[2] - platform.halfExtents[2] < 0) return false
    if (
      rings.some(
        (ring) =>
          distanceToPlatform(platform, ring.transform.position) <
          ring.majorRadius + ring.minorRadius + 40,
      )
    )
      return false
    if ([...platforms, ...added].some((other) => platformsMayOverlap(platform, other))) return false
    for (let i = 1; i < centers.length; i++) {
      if (intersectsRoute(platform, centers[i - 1]!, centers[i]!)) return false
    }
    return true
  }

  for (let distance = 250; distance <= 6250; distance += 300) {
    const start = createPlatform(
      'start',
      initial.position[0] - Math.cos(initialYaw) * distance,
      initial.position[1] - Math.sin(initialYaw) * distance,
      startTop,
      initialYaw,
      START_HALF_EXTENTS,
    )
    if (!isClear(start)) continue
    added.push(start)
    spawns.push(createSpawn(initial.id, start))
    break
  }
  if (!spawns.length) throw new Error('withCoursePlatforms: no clear starting platform found')

  if (Number.isInteger(interval) && interval > 0) {
    for (let i = interval; i < ordered.length; i += interval) {
      const checkpoint = ordered[i - 1]!
      const current = centers[i - 1]!
      const next = centers[i]!
      const ring = checkpoint.ringComponentId
        ? componentById.get(checkpoint.ringComponentId)
        : undefined
      const radius = ring?.type === 'ring' ? ring.majorRadius + ring.minorRadius : 350
      const yaw = heading(current, next, initialYaw)
      const lower = Math.max(120, current[2] - radius - 140)
      const tops = [
        lower,
        Math.max(120, current[2] - 120),
        Math.max(120, Math.min(current[2], next[2]) - 240),
      ]
      const offsets: readonly (readonly [number, number])[] = [
        [0, 0],
        [200, 0],
        [-200, 0],
        [0, 650],
        [0, -650],
        [250, 950],
        [250, -950],
        [-250, 1400],
        [-250, -1400],
        [0, 2200],
        [0, -2200],
      ]
      let chosen: PlatformComponent | undefined
      for (const top of tops) {
        for (const [forward, lateral] of offsets) {
          const x = current[0] + Math.cos(yaw) * forward - Math.sin(yaw) * lateral
          const y = current[1] + Math.sin(yaw) * forward + Math.cos(yaw) * lateral
          const facing = heading([x, y, top], next, yaw)
          const candidate = createPlatform(
            `cp-${checkpoint.order}`,
            x,
            y,
            top,
            facing,
            RECOVERY_HALF_EXTENTS,
          )
          if (isClear(candidate)) {
            chosen = candidate
            break
          }
        }
        if (chosen) break
      }
      if (!chosen) continue
      const spawn = createSpawn(`course-respawn-${checkpoint.order}`, chosen)
      added.push(chosen)
      spawns.push(spawn)
      respawnByOrder.set(checkpoint.order, spawn.id)
    }
  }

  const worldBounds = map.settings.worldBounds
  let expandedBounds = worldBounds
  if (worldBounds) {
    const min: [number, number, number] = [...worldBounds.min]
    const max: [number, number, number] = [...worldBounds.max]
    for (const platform of added) {
      const [x, y, z] = platform.transform.position
      const r = Math.hypot(platform.halfExtents[0], platform.halfExtents[1]) + 100
      min[0] = Math.min(min[0], x - r)
      max[0] = Math.max(max[0], x + r)
      min[1] = Math.min(min[1], y - r)
      max[1] = Math.max(max[1], y + r)
      min[2] = Math.min(min[2], z - platform.halfExtents[2] - 100)
      max[2] = Math.max(max[2], z + platform.halfExtents[2] + 100)
    }
    expandedBounds = { ...worldBounds, min, max }
  }

  return {
    ...map,
    settings: {
      ...map.settings,
      respawn: {
        ...map.settings.respawn,
        platformRecovery: true,
      },
      fallDetection: { kind: 'z-threshold', z: 70 },
      ...(expandedBounds ? { worldBounds: expandedBounds } : {}),
    },
    spawnPoints: [...spawns, ...map.spawnPoints.slice(1)],
    components: [...map.components, ...added],
    checkpoints: map.checkpoints.map((checkpoint) => {
      const respawnSpawnId = respawnByOrder.get(checkpoint.order)
      return respawnSpawnId ? { ...checkpoint, respawnSpawnId } : checkpoint
    }),
  }
}
