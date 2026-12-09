// Visual meshes and collision meshes use shared geometry buffers to keep their shapes aligned.

export interface GeometryBuffers {
  /** Flat `[forwardComp, rightComp, upComp, ...]` triples, physics-native local-axis order (see module doc comment). */
  positions: Float32Array
  /** Flat triangle indices (3 per triangle), into `positions`. */
  indices: Uint32Array
}

const DEFAULT_RADIAL_SEGMENTS = 24
const DEFAULT_TUBULAR_SEGMENTS = 12

export function buildTorusGeometry(
  majorRadius: number,
  minorRadius: number,
  radialSegments = DEFAULT_RADIAL_SEGMENTS,
  tubularSegments = DEFAULT_TUBULAR_SEGMENTS,
): GeometryBuffers {
  const positions: number[] = []
  for (let i = 0; i <= radialSegments; i++) {
    const u = (i / radialSegments) * Math.PI * 2
    for (let j = 0; j <= tubularSegments; j++) {
      const v = (j / tubularSegments) * Math.PI * 2
      const ringRadius = majorRadius + minorRadius * Math.cos(v)
      const forwardComp = minorRadius * Math.sin(v)
      const rightComp = ringRadius * Math.cos(u)
      const upComp = ringRadius * Math.sin(u)
      positions.push(forwardComp, rightComp, upComp)
    }
  }

  const indices: number[] = []
  const vertsPerRow = tubularSegments + 1
  for (let i = 0; i < radialSegments; i++) {
    for (let j = 0; j < tubularSegments; j++) {
      const a = i * vertsPerRow + j
      const b = a + vertsPerRow
      const c = b + 1
      const d = a + 1
      indices.push(a, b, d, b, c, d)
    }
  }

  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) }
}

/**
 * Permutes a flat physics-native-local buffer (see module doc comment: `[forwardComp, rightComp,
 * upComp, ...]`) into Three.js's own canonical local-axis order (`x = right, y = up, z = -forward` —
 * conventions.ts/coordinates.ts's "forward is local -Z" rule). This is the one place that reconciles
 * the two engines' different local-axis labelings for a shared geometry buffer — a fixed, pure,
 * position-independent permutation, not a second independently-authored geometry. Derivation and a
 * cross-check against `rocketSimRotMatToThreeQuaternion` live in geometry.test.ts.
 */
export function physicsLocalToThreeLocal(positions: Float32Array): Float32Array {
  const out = new Float32Array(positions.length)
  for (let i = 0; i < positions.length; i += 3) {
    const forwardComp = positions[i]!
    const rightComp = positions[i + 1]!
    const upComp = positions[i + 2]!
    out[i] = rightComp
    out[i + 1] = upComp
    out[i + 2] = -forwardComp
  }
  return out
}

const DEFAULT_SPHERE_LAT_SEGMENTS = 6
const DEFAULT_SPHERE_LON_SEGMENTS = 8

/**
 * A coarse lat/long point cloud for an Obstacle's `shape: 'sphere'`, fed to `addShapeConvexHull` —
 * Bullet has no native sphere-collision primitive exposed by this bridge, so a convex hull is the
 * documented approximation (§4's "a small open design choice, not a blocker").
 */
export function buildSpherePoints(
  radius: number,
  latSegments = DEFAULT_SPHERE_LAT_SEGMENTS,
  lonSegments = DEFAULT_SPHERE_LON_SEGMENTS,
): Float32Array {
  const points: number[] = []
  for (let i = 0; i <= latSegments; i++) {
    const theta = (i / latSegments) * Math.PI // 0..PI from +up to -up
    const upComp = radius * Math.cos(theta)
    const ringRadius = radius * Math.sin(theta)
    for (let j = 0; j < lonSegments; j++) {
      const phi = (j / lonSegments) * Math.PI * 2
      const forwardComp = ringRadius * Math.cos(phi)
      const rightComp = ringRadius * Math.sin(phi)
      points.push(forwardComp, rightComp, upComp)
    }
  }
  return new Float32Array(points)
}

const DEFAULT_CYLINDER_SEGMENTS = 12

/**
 * A coarse point cloud for an Obstacle's `shape: 'cylinder'` (axis along local up), fed to
 * `addShapeConvexHull` — same "no native primitive" rationale as `buildSpherePoints`.
 */
export function buildCylinderPoints(
  radius: number,
  halfHeight: number,
  segments = DEFAULT_CYLINDER_SEGMENTS,
): Float32Array {
  const points: number[] = []
  for (const upComp of [-halfHeight, halfHeight]) {
    for (let j = 0; j < segments; j++) {
      const phi = (j / segments) * Math.PI * 2
      const forwardComp = radius * Math.cos(phi)
      const rightComp = radius * Math.sin(phi)
      points.push(forwardComp, rightComp, upComp)
    }
  }
  return new Float32Array(points)
}
