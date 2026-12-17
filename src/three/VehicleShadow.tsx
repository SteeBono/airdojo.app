import { useEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { isPresentationScheduled } from './renderFramePacer'
import { FRAME_PRIORITIES } from './framePriorities'
import {
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Quaternion,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type Group,
} from 'three'
import type { PlatformComponent } from '@/maps/types'
import { platformSurfaceZUU } from '@/maps/coursePlatforms'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { useSettingsStore } from '@/state/settingsStore'

const SHADOW_RESOLUTION = 256
const SHADOW_CAPTURE_SIZE = 6
const SHADOW_BASE_OPACITY = 0.8
const SHADOW_FADE_HEIGHT = 35
const SHADOW_GROUND_Y = 0.005

const SHADOW_BLUR_MIN = 0.8
const SHADOW_BLUR_MAX = 6
const SHADOW_BLUR_HEIGHT_FACTOR = 0.2

/**
 * How far the vehicle must move (scene units) or turn (quaternion dot
 * product threshold) since the last captured silhouette before the
 * Enhanced tier re-renders the offscreen pass. Both are generous relative
 * to the shadow's low 256px resolution and small on-screen footprint, so
 * skipped frames are visually indistinguishable from re-captured ones.
 */
const SILHOUETTE_POSITION_EPSILON = 0.02
const SILHOUETTE_ROTATION_DOT_EPSILON = 0.99995

const SHARED_VERTEX_SHADER = `
  varying vec2 vUv;

  void main() {
    vUv = uv;

    gl_Position =
      projectionMatrix *
      modelViewMatrix *
      vec4(position, 1.0);
  }
`

/** Minimal/Standard: a cheap radial gradient, no offscreen pass at all. */
const PROCEDURAL_FRAGMENT_SHADER = `
  uniform float uOpacity;
  uniform float uBlur;

  varying vec2 vUv;

  void main() {
    vec2 centered = vUv - 0.5;
    float dist = length(centered) * 2.0;

    float softness = clamp(uBlur / SHADOW_BLUR_MAX_CONST, 0.06, 1.0);
    float alpha = 1.0 - smoothstep(0.3, 0.3 + softness, dist);

    gl_FragColor = vec4(0.0, 0.0, 0.0, alpha * uOpacity);
  }
`.replace('SHADOW_BLUR_MAX_CONST', SHADOW_BLUR_MAX.toFixed(1))

/** Enhanced: the actual vehicle silhouette, blurred. */
const SILHOUETTE_FRAGMENT_SHADER = `
  uniform sampler2D uShadowMap;
  uniform float uOpacity;
  uniform float uBlur;
  uniform vec2 uTexelSize;

  varying vec2 vUv;

  void main() {
    vec2 offset = uTexelSize * uBlur;

    float alpha = 0.0;

    alpha += texture2D(
      uShadowMap, vUv
    ).a * 0.25;

    alpha += texture2D(
      uShadowMap, vUv + vec2(offset.x, 0.0)
    ).a * 0.125;

    alpha += texture2D(
      uShadowMap, vUv - vec2(offset.x, 0.0)
    ).a * 0.125;

    alpha += texture2D(
      uShadowMap, vUv + vec2(0.0, offset.y)
    ).a * 0.125;

    alpha += texture2D(
      uShadowMap, vUv - vec2(0.0, offset.y)
    ).a * 0.125;

    alpha += texture2D(
      uShadowMap, vUv + offset
    ).a * 0.0625;

    alpha += texture2D(
      uShadowMap, vUv - offset
    ).a * 0.0625;

    alpha += texture2D(
      uShadowMap,
      vUv + vec2(offset.x, -offset.y)
    ).a * 0.0625;

    alpha += texture2D(
      uShadowMap,
      vUv + vec2(-offset.x, offset.y)
    ).a * 0.0625;

    gl_FragColor = vec4(
      0.0,
      0.0,
      0.0,
      alpha * uOpacity
    );
  }
`

interface VehicleShadowProps {
  vehicleRef: RefObject<Group | null>
  enabled?: boolean

  /** Optional static level platforms that can receive the shadow. */
  platforms?: readonly PlatformComponent[]
}

interface SilhouetteResources {
  scene: Scene
  camera: OrthographicCamera
  target: WebGLRenderTarget
  silhouetteMaterial: MeshBasicMaterial
  proxies: Map<Mesh, Mesh>
  activeMeshes: Set<Mesh>
  /** Reset to an impossible value so the first frame always captures. */
  lastCapturedPosition: Vector3
  lastCapturedQuaternion: Quaternion
  /** Scratch objects for saving/restoring renderer state around the capture pass. */
  savedClearColor: Color
  savedViewport: Vector4
  savedScissor: Vector4
}

/**
 * Projects a vehicle shadow onto the arena floor or the highest supported
 * level platform below it.
 *
 * Minimal/Standard (the default, integrated-GPU-friendly tiers) use a cheap
 * procedural radial-gradient shader — no offscreen pass, no extra vehicle
 * geometry draw. Enhanced preserves the original approach: the actual
 * visual vehicle silhouette rendered into an offscreen render target via a
 * dedicated scene and orthographic camera, so its resources are only
 * allocated while Enhanced is actually selected.
 *
 * The original vehicle geometry is reused without modifying its
 * materials, visibility, transforms or physics representation.
 */
export function VehicleShadow({ vehicleRef, enabled = true, platforms }: VehicleShadowProps) {
  const meshRef = useRef<Mesh>(null)
  const materialRef = useRef<ShaderMaterial>(null)

  const isEnhanced = useSettingsStore(
    (s) => s.environmentQuality === 'enhanced' && !s.videoSettings.ultraLight,
  )

  const silhouette = useMemo<SilhouetteResources | null>(() => {
    if (!isEnhanced) return null

    const scene = new Scene()
    const halfSize = SHADOW_CAPTURE_SIZE / 2

    const camera = new OrthographicCamera(-halfSize, halfSize, halfSize, -halfSize, 0.1, 100)

    // Look vertically down while preserving the world X/Z orientation.
    camera.position.set(0, 20, 0)
    camera.up.set(0, 0, -1)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld(true)

    const target = new WebGLRenderTarget(SHADOW_RESOLUTION, SHADOW_RESOLUTION, {
      depthBuffer: true,
      stencilBuffer: false,
    })

    // Render all vehicle geometry as an opaque silhouette.
    const silhouetteMaterial = new MeshBasicMaterial({
      color: '#ffffff',
      side: DoubleSide,
      toneMapped: false,
    })

    return {
      scene,
      camera,
      target,
      silhouetteMaterial,
      proxies: new Map<Mesh, Mesh>(),
      activeMeshes: new Set<Mesh>(),
      lastCapturedPosition: new Vector3(Infinity, Infinity, Infinity),
      lastCapturedQuaternion: new Quaternion(0, 0, 0, 0),
      savedClearColor: new Color(),
      savedViewport: new Vector4(),
      savedScissor: new Vector4(),
    }
  }, [isEnhanced])

  // Disposes whichever silhouette resources are superseded, whether by a
  // quality change (old instance replaced, possibly by `null`) or unmount.
  // Never touches the shared GLTF asset cache — only locally-owned proxy
  // meshes, which reference (not own) the cached geometry, plus this
  // component's own scene/target/material.
  useEffect(() => {
    return () => {
      if (!silhouette) return
      silhouette.scene.clear()
      silhouette.proxies.clear()
      silhouette.target.dispose()
      silhouette.silhouetteMaterial.dispose()
    }
  }, [silhouette])

  const silhouetteUniforms = useMemo(() => {
    if (!silhouette) return null

    return {
      uShadowMap: {
        value: silhouette.target.texture,
      },
      uOpacity: {
        value: SHADOW_BASE_OPACITY,
      },
      uBlur: {
        value: SHADOW_BLUR_MIN,
      },
      uTexelSize: {
        value: new Vector2(1 / SHADOW_RESOLUTION, 1 / SHADOW_RESOLUTION),
      },
    }
  }, [silhouette])

  const proceduralUniforms = useMemo(
    () => ({
      uOpacity: {
        value: SHADOW_BASE_OPACITY,
      },
      uBlur: {
        value: SHADOW_BLUR_MIN,
      },
    }),
    [],
  )

  useFrame(({ gl }) => {
    if (!isPresentationScheduled(gl)) return
    const mesh = meshRef.current
    const material = materialRef.current
    const vehicle = vehicleRef.current

    if (!mesh || !material) return

    if (!enabled || !vehicle) {
      mesh.visible = false
      return
    }

    const visual = vehicle.getObjectByName('vehicle-visual')

    if (!visual) {
      mesh.visible = false
      return
    }

    const [x, y, z] = [vehicle.position.x, vehicle.position.y, vehicle.position.z]

    // RocketSim is Z-up; Three is Y-up with scene Z = -RocketSim Y.
    const surfaceY = platforms
      ? platformSurfaceZUU(platforms, [x / UU_TO_SCENE, -z / UU_TO_SCENE, y / UU_TO_SCENE]) *
        UU_TO_SCENE
      : 0

    const altitude = Math.max(0, y - surfaceY)

    const opacity = SHADOW_BASE_OPACITY * Math.exp(-altitude / SHADOW_FADE_HEIGHT)

    if (opacity < 0.01) {
      mesh.visible = false
      return
    }

    const blur = Math.min(SHADOW_BLUR_MAX, SHADOW_BLUR_MIN + altitude * SHADOW_BLUR_HEIGHT_FACTOR)

    if (silhouette) {
      // Ensure the model's current orientation, scale and offsets
      // are reflected in its world matrices.
      vehicle.updateWorldMatrix(true, true)

      const q = vehicle.quaternion
      const lastQ = silhouette.lastCapturedQuaternion
      const lastPos = silhouette.lastCapturedPosition

      const positionChanged =
        Math.abs(x - lastPos.x) > SILHOUETTE_POSITION_EPSILON ||
        Math.abs(y - lastPos.y) > SILHOUETTE_POSITION_EPSILON ||
        Math.abs(z - lastPos.z) > SILHOUETTE_POSITION_EPSILON

      const orientationChanged = Math.abs(q.dot(lastQ)) < SILHOUETTE_ROTATION_DOT_EPSILON

      if (positionChanged || orientationChanged) {
        const { activeMeshes } = silhouette

        activeMeshes.clear()

        visual.traverseVisible((object) => {
          if (!(object instanceof Mesh)) return

          activeMeshes.add(object)

          let proxy = silhouette.proxies.get(object)

          if (!proxy) {
            proxy = new Mesh(object.geometry, silhouette.silhouetteMaterial)

            proxy.matrixAutoUpdate = false
            proxy.frustumCulled = false

            silhouette.proxies.set(object, proxy)
            silhouette.scene.add(proxy)
          }

          // Reuse the actual world transform, including pitch, yaw,
          // roll, model scaling and visual position corrections.
          proxy.geometry = object.geometry
          proxy.matrix.copy(object.matrixWorld)

          // Center the offscreen rendering around the vehicle.
          const elements = proxy.matrix.elements

          elements[12] -= x
          elements[13] -= y
          elements[14] -= z

          proxy.matrixWorldNeedsUpdate = true
        })

        // Remove stale proxies when the selected vehicle changes.
        for (const [source, proxy] of silhouette.proxies) {
          if (!activeMeshes.has(source)) {
            silhouette.scene.remove(proxy)
            silhouette.proxies.delete(source)
          }
        }

        if (activeMeshes.size === 0) {
          mesh.visible = false
          return
        }

        // Preserve the main renderer's state, including any settings
        // used by the reflective floor.
        const previousTarget = gl.getRenderTarget()
        const previousClearAlpha = gl.getClearAlpha()
        const previousAutoClear = gl.autoClear
        const previousScissorTest = gl.getScissorTest()

        const {
          savedClearColor: clearColor,
          savedViewport: viewport,
          savedScissor: scissor,
        } = silhouette

        gl.getClearColor(clearColor)
        gl.getViewport(viewport)
        gl.getScissor(scissor)

        try {
          gl.setRenderTarget(silhouette.target)
          gl.setViewport(0, 0, SHADOW_RESOLUTION, SHADOW_RESOLUTION)
          gl.setScissorTest(false)
          gl.setClearColor(0x000000, 0)
          gl.autoClear = false
          gl.clear(true, true, false)

          gl.render(silhouette.scene, silhouette.camera)
        } finally {
          gl.setRenderTarget(previousTarget)
          gl.setClearColor(clearColor, previousClearAlpha)
          gl.setViewport(viewport)
          gl.setScissor(scissor)
          gl.setScissorTest(previousScissorTest)
          gl.autoClear = previousAutoClear
        }

        lastPos.set(x, y, z)
        lastQ.copy(q)
      }
    }

    // Keep the projected silhouette on the receiving surface.
    mesh.position.set(x, surfaceY + SHADOW_GROUND_Y, z)

    material.uniforms.uOpacity!.value = opacity
    material.uniforms.uBlur!.value = blur

    mesh.visible = true
  }, FRAME_PRIORITIES.EFFECTS)

  const uniforms = silhouette && silhouetteUniforms ? silhouetteUniforms : proceduralUniforms

  const fragmentShader =
    silhouette && silhouetteUniforms ? SILHOUETTE_FRAGMENT_SHADER : PROCEDURAL_FRAGMENT_SHADER

  return (
    <mesh
      // Quality changes are rare (a Settings toggle, not a hot path), so a
      // clean remount when switching between the procedural and silhouette
      // shaders is simpler and safer than mutating shader source in place.
      key={isEnhanced ? 'enhanced' : 'procedural'}
      ref={meshRef}
      rotation={[-Math.PI / 2, 0, 0]}
      renderOrder={1}
      visible={false}
    >
      <planeGeometry args={[SHADOW_CAPTURE_SIZE, SHADOW_CAPTURE_SIZE]} />

      <shaderMaterial
        ref={materialRef}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        toneMapped={false}
        vertexShader={SHARED_VERTEX_SHADER}
        fragmentShader={fragmentShader}
      />
    </mesh>
  )
}
