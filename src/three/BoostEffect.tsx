import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { FRAME_PRIORITIES } from './framePriorities'
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three'

export interface BoostFrame {
  active: boolean
  /** Nozzle position in scene/world units. */
  position: Vector3
  /** World-space direction pointing OUT of the exhaust (opposite forward). */
  direction: Vector3
  /** Optional world-space vehicle velocity in scene units per second. */
  velocity?: Vector3
}

interface Props {
  /** Fill the supplied reusable object; return false if telemetry is unavailable. */
  readFrame: (out: BoostFrame) => boolean
  enabled?: boolean
  resetKey?: string | number
  rate?: number
  lifetime?: number
  speed?: number
  spreadDeg?: number
  size?: number
  maxParticles?: number
  velocityInheritance?: number
  teleportDistance?: number
}

const vertexShader = `
  attribute float aLife;
  attribute float aSize;
  uniform float uPixelHeight;
  varying float vLife;
  void main() {
    vLife = aLife;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * projectionMatrix[1][1] * uPixelHeight * 0.5 / max(-mv.z, 0.1), 1.0, 64.0);
  }
`
const fragmentShader = `
  varying float vLife;
  void main() {
    if (vLife <= 0.0) discard;
    float r = length(gl_PointCoord - vec2(0.5)) * 2.0;
    float alpha = (1.0 - smoothstep(0.05, 1.0, r)) * vLife;
    vec3 color = mix(vec3(1.0, 0.21, 0.015), vec3(1.0, 0.86, 0.42), vLife);
    gl_FragColor = vec4(color, alpha);
  }
`

export function BoostEffect({
  readFrame,
  enabled = true,
  resetKey,
  rate = 100,
  lifetime = 0.25,
  speed = 18,
  spreadDeg = 12,
  size = 0.3,
  maxParticles = 128,
  velocityInheritance = 0.35,
  teleportDistance = 12,
}: Props) {
  const capacity = Math.max(1, Math.floor(maxParticles))
  const pool = useMemo(() => {
    const positions = new Float32Array(capacity * 3)
    const velocities = new Float32Array(capacity * 3)
    const life = new Float32Array(capacity)
    const duration = new Float32Array(capacity)
    const sizes = new Float32Array(capacity)
    const opacity = new Float32Array(capacity)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage))
    geometry.setAttribute('aLife', new BufferAttribute(opacity, 1).setUsage(DynamicDrawUsage))
    geometry.setAttribute('aSize', new BufferAttribute(sizes, 1).setUsage(DynamicDrawUsage))
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { uPixelHeight: { value: 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: AdditiveBlending,
      toneMapped: false,
    })
    return {
      positions,
      velocities,
      life,
      duration,
      sizes,
      opacity,
      geometry,
      material,
    }
  }, [capacity])
  const state = useRef({
    cursor: 0,
    carry: 0,
    wasActive: false,
    hasPrevious: false,
    previous: new Vector3(),
    frame: {
      active: false,
      position: new Vector3(),
      direction: new Vector3(),
      velocity: new Vector3(),
    } as BoostFrame,
    direction: new Vector3(),
    tangent: new Vector3(),
    bitangent: new Vector3(),
    ray: new Vector3(),
    up: new Vector3(0, 1, 0),
    right: new Vector3(1, 0, 0),
    pixels: new Vector2(),
  })

  useEffect(
    () => () => {
      pool.geometry.dispose()
      pool.material.dispose()
    },
    [pool],
  )
  useEffect(() => {
    pool.life.fill(0)
    pool.opacity.fill(0)
    pool.geometry.attributes.aLife!.needsUpdate = true
    Object.assign(state.current, {
      cursor: 0,
      carry: 0,
      hasPrevious: false,
      wasActive: false,
    })
  }, [pool, resetKey, enabled])

  useFrame(({ gl }, delta) => {
    if (!enabled) return
    const s = state.current
    const dt = Math.min(delta, 0.05)
    const valid = readFrame(s.frame)
    const f = s.frame
    if (valid && s.hasPrevious && s.previous.distanceTo(f.position) > teleportDistance) {
      pool.life.fill(0)
      pool.opacity.fill(0)
      s.carry = 0
      s.hasPrevious = false
      s.wasActive = false
    }
    for (let i = 0; i < capacity; i++) {
      const life = pool.life[i]!
      if (life <= 0) continue
      const remainingLife = Math.max(0, life - dt)
      pool.life[i] = remainingLife
      const t = remainingLife / pool.duration[i]!
      const j = i * 3
      pool.positions[j] = pool.positions[j]! + pool.velocities[j]! * dt
      pool.positions[j + 1] = pool.positions[j + 1]! + pool.velocities[j + 1]! * dt
      pool.positions[j + 2] = pool.positions[j + 2]! + pool.velocities[j + 2]! * dt
      pool.opacity[i] = t
      pool.sizes[i] = size * (0.35 + 0.65 * t)
    }
    const active = valid && f.active && f.direction.lengthSq() > 1e-8
    if (active) {
      s.direction.copy(f.direction).normalize()
      s.tangent
        .crossVectors(s.direction, Math.abs(s.direction.y) > 0.95 ? s.right : s.up)
        .normalize()
      s.bitangent.crossVectors(s.direction, s.tangent)
      s.carry += Math.max(0, rate) * dt
      const count = Math.min(capacity, Math.floor(s.carry))
      s.carry -= Math.floor(s.carry)
      const emitCount = !s.wasActive && count === 0 ? 1 : count
      const spread = Math.tan((Math.min(80, Math.max(0, spreadDeg)) * Math.PI) / 180)
      for (let n = 0; n < emitCount; n++) {
        const i = s.cursor++ % capacity
        const j = i * 3
        const t = s.hasPrevious && s.wasActive ? (n + 1) / emitCount : 1
        pool.positions[j] = s.hasPrevious
          ? s.previous.x + (f.position.x - s.previous.x) * t
          : f.position.x
        pool.positions[j + 1] = s.hasPrevious
          ? s.previous.y + (f.position.y - s.previous.y) * t
          : f.position.y
        pool.positions[j + 2] = s.hasPrevious
          ? s.previous.z + (f.position.z - s.previous.z) * t
          : f.position.z
        const angle = Math.random() * Math.PI * 2
        const radius = Math.sqrt(Math.random()) * spread
        s.ray
          .copy(s.direction)
          .addScaledVector(s.tangent, Math.cos(angle) * radius)
          .addScaledVector(s.bitangent, Math.sin(angle) * radius)
          .normalize()
          .multiplyScalar(speed * (0.8 + Math.random() * 0.4))
        if (f.velocity) s.ray.addScaledVector(f.velocity, velocityInheritance)
        pool.velocities[j] = s.ray.x
        pool.velocities[j + 1] = s.ray.y
        pool.velocities[j + 2] = s.ray.z
        pool.duration[i] = pool.life[i] = Math.max(0.01, lifetime * (0.8 + Math.random() * 0.4))
        pool.opacity[i] = 1
        pool.sizes[i] = size
      }
    } else s.carry = 0
    s.wasActive = active
    s.hasPrevious = valid
    if (valid) s.previous.copy(f.position)
    gl.getDrawingBufferSize(s.pixels)
    pool.material.uniforms.uPixelHeight!.value = s.pixels.y
    pool.geometry.attributes.position!.needsUpdate = true
    pool.geometry.attributes.aLife!.needsUpdate = true
    pool.geometry.attributes.aSize!.needsUpdate = true
  }, FRAME_PRIORITIES.EFFECTS)

  // Mount at scene root, never inside the moving vehicle group.
  return (
    <points
      geometry={pool.geometry}
      material={pool.material}
      frustumCulled={false}
      visible={enabled}
      dispose={null}
    />
  )
}
