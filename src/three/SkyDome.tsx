import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BackSide, Color, Mesh, ShaderMaterial } from 'three'

export interface SkyDomeColors {
  zenith: string
  sky: string
  horizon: string
}

// Deepened/retuned after a user-supplied reference image asked for a moodier, richer sky than the
// original pastel gradient — same 3-stop structure, darker and more saturated throughout.
export const DEFAULT_SKY_COLORS: SkyDomeColors = {
  zenith: '#0f2a4a',
  sky: '#2f6fa8',
  horizon: '#d9e9f5',
}

/** Scene-unit radius of the dome — comfortably inside Scene.tsx's far clipping plane, well outside any camera preset/chase distance. */
const DOME_RADIUS = 2200

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDirection;
  void main() {
    vWorldDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// Three-stop vertical gradient (horizon -> mid-sky -> zenith) plus a static procedural cloud band —
// no time-based animation of any kind anywhere in this shader (per "No distracting sky animations"):
// the cloud noise is sampled purely from view DIRECTION (vWorldDirection, fixed since this dome never
// rotates), not from any time uniform, so the same direction always produces the exact same cloud
// wisp, every frame, forever — it reads as a richer static sky, not moving weather. The horizon stop
// is left slightly warm by callers (see DEFAULT_SKY_COLORS) for "subtle atmospheric color variation."
const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 zenithColor;
  uniform vec3 skyColor;
  uniform vec3 horizonColor;
  varying vec3 vWorldDirection;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(a, b, u.x) + (c - a) * u.y * (1.0 - u.x) + (d - b) * u.x * u.y;
  }
  float cloudNoise(vec2 p) {
    float v = valueNoise(p) * 0.6;
    v += valueNoise(p * 2.3) * 0.3;
    v += valueNoise(p * 4.7) * 0.1;
    return v;
  }

  void main() {
    float h = clamp(vWorldDirection.y, 0.0, 1.0);
    vec3 lower = mix(horizonColor, skyColor, smoothstep(0.0, 0.4, h));
    vec3 color = mix(lower, zenithColor, smoothstep(0.25, 1.0, h));

    // Confined to the mid-sky band only — never at the zenith (would look like noise overhead) or
    // right at the horizon (would muddy the one clean reference line "clearly recognizable
    // world-space horizon" asks for).
    float cloudBand = smoothstep(0.08, 0.3, h) * (1.0 - smoothstep(0.55, 0.85, h));
    float n = cloudNoise(vWorldDirection.xz * 1.6);
    float clouds = smoothstep(0.58, 0.78, n) * cloudBand;
    color = mix(color, vec3(0.96, 0.98, 1.0), clouds * 0.4);

    gl_FragColor = vec4(color, 1.0);
  }
`

interface SkyDomeProps {
  colors?: SkyDomeColors
}

export function SkyDome({ colors = DEFAULT_SKY_COLORS }: SkyDomeProps) {
  const camera = useThree((state) => state.camera)
  const meshRef = useRef<Mesh>(null)

  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          zenithColor: { value: new Color(colors.zenith) },
          skyColor: { value: new Color(colors.sky) },
          horizonColor: { value: new Color(colors.horizon) },
        },
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        side: BackSide,
        depthWrite: false,
        fog: false,
      }),
    [colors.zenith, colors.sky, colors.horizon],
  )

  useEffect(() => () => material.dispose(), [material])

  useFrame(() => {
    meshRef.current?.position.copy(camera.position)
  })

  return (
    <mesh ref={meshRef} renderOrder={-1} material={material}>
      <sphereGeometry args={[DOME_RADIUS, 24, 16]} />
    </mesh>
  )
}
