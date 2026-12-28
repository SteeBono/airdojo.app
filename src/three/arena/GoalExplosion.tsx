import { playGoalExplosion } from '@/audio/goalExplosionAudio'
import { useUIStore } from '@/state/uiStore'
import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  AdditiveBlending,
  Color,
  Object3D,
  Vector3,
  type Group,
  type Mesh,
  type ShaderMaterial,
  type InstancedMesh,
} from 'three'
import type { GoalClip } from '@/physics/goalReplay'
import { FRAME_PRIORITIES } from '../framePriorities'

const vertexShader = `
  varying vec2 point;
  void main() {
    point = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
  }
`
const fragmentShader = `
  varying vec2 point;
  uniform float age;
  uniform vec3 tint;
  void main() {
    vec2 p = point;
    p.y -= 0.13 * age;
    float r = length(p);
    float a = atan(p.y, p.x + 0.0001);
    float wave = 1.0 - exp(-4.2 * (age + 0.025));
    float burst = 0.12 + 0.47 * wave;
    float turbulence = 0.09 * sin(a * 7.0 - age * 5.0) + 0.065 * sin(a * 13.0 + r * 14.0)
                     + 0.05 * sin(a * 29.0 + age * 10.0);
    float d = r / burst + turbulence;
    float core = (1.0 - smoothstep(0.0, 1.0, d)) * exp(-3.7 * age);
    float rim = exp(-abs(d - 0.79) * 9.0) * exp(-3.8 * age);
    float ring = exp(-abs(r - 0.84 * wave) * 105.0) * exp(-3.0 * age);
    float rays = pow(abs(sin(a * 18.0 + sin(a * 11.0))), 16.0)
               * (1.0 - smoothstep(0.0, 0.96 * wave, r)) * exp(-4.0 * age);
    vec3 light = tint * (core * 5.0 + rim * 1.7 + ring * 1.8 + rays * 3.0)
               + vec3(1.0, 0.94, 0.84) * (core * core * 9.0 + 0.4 * ring);
    gl_FragColor = vec4(light, (1.0 - smoothstep(0.8, 1.3, age)) * (1.0 - smoothstep(0.83,1.0,r)));
    #include <colorspace_fragment>
  }
`

const SPARKS = 144
interface Props {
  clip: GoalClip
  ballRef: RefObject<Group | null>
  replayTime?: RefObject<number>
}

// No wall clock or timers. The same burst plays from the crossing on both timelines.
export function GoalExplosion({ clip, ballRef, replayTime }: Props) {
  const soundPlayed = useRef(false)
  const stopSound = useRef<(() => void) | undefined>(undefined)
  const group = useRef<Group>(null)
  const flash = useRef<Mesh>(null)
  const material = useRef<ShaderMaterial>(null)
  const sparks = useRef<InstancedMesh>(null)
  const side = clip.outcome === 'Goal' ? 1 : -1
  const [fx] = useState(() => ({
    origin: new Vector3(...clip.origin),
    particle: new Object3D(),
    direction: new Vector3(),
    up: new Vector3(0, 1, 0),
    uniforms: { age: { value: 0 }, tint: { value: new Color(side > 0 ? '#ff660d' : '#138cff') } },
  }))
  useLayoutEffect(() => {
    const ball = ballRef.current
    if (ball) ball.visible = !!replayTime
    return () => {
      stopSound.current?.()
      if (ball) ball.visible = true
    }
  }, [ballRef, replayTime])
  useFrame(({ camera }) => {
    const age = replayTime ? replayTime.current - clip.seconds : clip.history.celebrationSeconds
    const active = age >= 0
    if (useUIStore.getState().isPauseMenuOpen) stopSound.current?.()
    else if (active && !soundPlayed.current) {
      soundPlayed.current = true
      stopSound.current = playGoalExplosion()
    }
    const ball = ballRef.current
    if (ball) ball.visible = !active
    if (!group.current || !flash.current || !material.current || !sparks.current) return
    group.current.visible = active && age < 1.5
    if (!group.current.visible) return
    material.current.uniforms.age!.value = age
    flash.current.quaternion.copy(camera.quaternion)
    const particle = fx.particle
    for (let i = 0; i < SPARKS; i++) {
      const angle = i * 2.399963
      const speed = 14 + ((i * 37) % 43)
      const life = 0.42 + ((i * 19) % 99) * 0.01
      const fade = Math.max(0, 1 - age / life)
      const distance = (speed * (1 - Math.exp(-2.4 * age))) / 2.4
      const dir = fx.direction
        .set(
          Math.cos(angle),
          Math.sin(angle) * 0.84 + 0.36,
          side * (0.18 + ((i * 31) % 79) * 0.015),
        )
        .normalize()
      particle.position.copy(dir).multiplyScalar(distance)
      particle.position.addScaledVector(fx.up, -7 * age * age)
      particle.scale.set(0.16 * fade, (1.1 + speed * 0.03) * fade, 0.16 * fade)
      particle.quaternion.setFromUnitVectors(fx.up, dir)
      particle.updateMatrix()
      sparks.current.setMatrixAt(i, particle.matrix)
    }
    sparks.current.instanceMatrix.needsUpdate = true
  }, FRAME_PRIORITIES.CAMERA + 0.1)
  return (
    <group ref={group} name="goal-explosion" position={fx.origin} visible={false}>
      <mesh ref={flash} position={[0, 0, side * 2.6]} renderOrder={7}>
        <planeGeometry args={[46, 46]} />
        <shaderMaterial
          ref={material}
          uniforms={fx.uniforms}
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <instancedMesh
        ref={sparks}
        args={[undefined, undefined, SPARKS]}
        frustumCulled={false}
        renderOrder={8}
      >
        <octahedronGeometry args={[1, 0]} />
        <meshBasicMaterial
          color={side > 0 ? '#ffb347' : '#61deff'}
          transparent
          depthWrite={false}
          blending={AdditiveBlending}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  )
}
