// Model scale and orientation offsets affect rendering only, not the physical hitbox. Align the nose with local -Z.
import { useMemo, type RefObject } from 'react'
import { Center, useGLTF, useTexture } from '@react-three/drei'
import {
  Box3,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  NoColorSpace,
  Quaternion,
  RepeatWrapping,
  Source,
  SRGBColorSpace,
  Vector3,
  type Texture,
} from 'three'
import type { Vector3Tuple, Orientation } from '@/engine/types'
import { OCTANE_REST_HEIGHT_SCENE } from '@/physics/coordinates'
import {
  DEFAULT_VEHICLE_SKIN,
  VEHICLE_AVAILABLE_SKINS,
  type VehicleSkin,
} from '@/constants/vehicleSkins'
import { useFrame } from '@react-three/fiber'
import type { VehicleRuntime } from '../vehicle/vehicleRuntime'
import { FRAME_PRIORITIES } from './framePriorities'

interface GltfVehicleConfig {
  url: string
  wheelUrl: string
  wheelTireBaseColorUrl: string
  wheelTireNormalUrl: string
  wheelTireRoughnessUrl: string
  colorsPath?: string
  scale: number
  yawOffsetRad: number
  /** Additional visual offset in scene units, relative to the physics origin. */
  positionOffset: readonly [number, number, number]
  /** Additional scale correction along the native model axes. */
  scaleCorrection: readonly [number, number, number]
}

export const GLTF_VEHICLE_CONFIG = {
  brixen: {
    url: '/models/brixen/scene.glb',
    wheelUrl: '/models/brixen/wheel.glb',
    wheelTireBaseColorUrl: '/models/brixen/wheels/tire-basecolor.webp',
    wheelTireNormalUrl: '/models/brixen/wheels/tire-normal.webp',
    wheelTireRoughnessUrl: '/models/brixen/wheels/tire-roughness.webp',
    colorsPath: '/models/brixen/skins',
    scale: 1.59,
    scaleCorrection: [1, 0.98, 1],
    yawOffsetRad: -Math.PI / 2,
    positionOffset: [0, 0, -0.3],
  },
  ryvex: {
    url: '/models/ryvex/scene.glb',
    wheelUrl: '/models/ryvex/wheel.glb',
    wheelTireBaseColorUrl: '/models/ryvex/wheels/tire-basecolor.webp',
    wheelTireNormalUrl: '/models/ryvex/wheels/tire-normal.webp',
    wheelTireRoughnessUrl: '/models/ryvex/wheels/tire-roughness.webp',
    colorsPath: '/models/ryvex/skins',
    scale: 1.59,
    scaleCorrection: [1, 0.83, 0.94],
    yawOffsetRad: -Math.PI / 2,
    positionOffset: [0, 0, -0.3],
  },
} as const satisfies Record<string, GltfVehicleConfig>

export type GltfVehicleId = keyof typeof GLTF_VEHICLE_CONFIG

interface VehicleModelGltfProps {
  modelId: GltfVehicleId
  orientation: Orientation
  velocity?: Vector3Tuple
  steering?: number
  simulationSpeed?: number
  skin?: VehicleSkin

  vehicleRef?: RefObject<Group | null>
  telemetryRef?: RefObject<VehicleRuntime | null>
}

interface VehicleModelInstanceProps extends VehicleModelGltfProps {
  colorTexture?: Texture
}

/**
 * Loads the alternative texture only when the vehicle
 * supports it and the blue color is selected.
 */
function ColoredVehicleModel({
  textureUrl,
  ...props
}: VehicleModelGltfProps & { textureUrl: string }) {
  const texture = useTexture(textureUrl)

  return <VehicleModelInstance {...props} colorTexture={texture} />
}

/**
 * Selects the appropriate vehicle texture.
 * Must be rendered inside a Suspense boundary.
 */
export function VehicleModelGltf({
  modelId,
  orientation,
  velocity,
  steering = 0,
  simulationSpeed = 1,
  skin = DEFAULT_VEHICLE_SKIN,
  vehicleRef,
  telemetryRef,
}: VehicleModelGltfProps) {
  const config: GltfVehicleConfig = GLTF_VEHICLE_CONFIG[modelId]

  const availableSkins: readonly VehicleSkin[] = VEHICLE_AVAILABLE_SKINS[modelId]

  const effectiveSkin = availableSkins.includes(skin) ? skin : DEFAULT_VEHICLE_SKIN

  if (config.colorsPath) {
    return (
      <ColoredVehicleModel
        modelId={modelId}
        orientation={orientation}
        velocity={velocity}
        steering={steering}
        simulationSpeed={simulationSpeed}
        skin={effectiveSkin}
        textureUrl={`${config.colorsPath}/${effectiveSkin}.webp`}
        vehicleRef={vehicleRef}
        telemetryRef={telemetryRef}
      />
    )
  }

  return (
    <VehicleModelInstance
      modelId={modelId}
      orientation={orientation}
      velocity={velocity}
      steering={steering}
      simulationSpeed={simulationSpeed}
      skin={effectiveSkin}
      vehicleRef={vehicleRef}
      telemetryRef={telemetryRef}
    />
  )
}

/**
 * Renders the vehicle independently from its physical
 * representation in RocketSim.
 */
function VehicleModelInstance({
  modelId,
  orientation,
  colorTexture,
  velocity,
  steering = 0,
  simulationSpeed = 1,
  vehicleRef,
  telemetryRef,
}: VehicleModelInstanceProps) {
  const config = GLTF_VEHICLE_CONFIG[modelId]
  const { scene } = useGLTF(config.url)
  const { scene: wheelScene } = useGLTF(config.wheelUrl)

  const wheelTextures = useTexture({
    baseColor: config.wheelTireBaseColorUrl,
    normal: config.wheelTireNormalUrl,
    roughness: config.wheelTireRoughnessUrl,
  })

  useMemo(() => {
    wheelTextures.baseColor.colorSpace = SRGBColorSpace
    wheelTextures.normal.colorSpace = NoColorSpace
    wheelTextures.roughness.colorSpace = NoColorSpace

    for (const texture of Object.values(wheelTextures)) {
      texture.flipY = false
      texture.wrapS = RepeatWrapping
      texture.anisotropy = 8
      texture.needsUpdate = true
    }
  }, [wheelTextures])

  const wheelRadius = useMemo(() => {
    const box = new Box3().setFromObject(wheelScene)
    const size = box.getSize(new Vector3())

    return (size.y * config.scale * config.scaleCorrection[1]) / 2
  }, [wheelScene, config.scale, config.scaleCorrection])

  const createWheelInstance = () => {
    const wheel = wheelScene.clone(true)

    wheel.traverse((object) => {
      if (!(object instanceof Mesh)) return

      const adjustMaterial = (originalMaterial: MeshStandardMaterial) => {
        const material = originalMaterial.clone()

        const name = `${object.name} ${material.name}`.toLowerCase()

        material.envMapIntensity = 1.2

        if (name.includes('tire') || name.includes('tread') || name.includes('sidewall')) {
          material.color.set('#ffffff')

          material.map = wheelTextures.baseColor
          material.normalMap = wheelTextures.normal
          material.roughnessMap = wheelTextures.roughness

          material.metalness = 0
          material.roughness = 1
          material.normalScale.set(0.7, 0.7)
        } else if (name.includes('rim')) {
          material.color.set('#bfc5cf')
          material.metalness = 0.85
          material.roughness = 0.35
        } else if (name.includes('hub')) {
          material.color.set('#6f7783')
          material.metalness = 0.7
          material.roughness = 0.5
        }

        material.needsUpdate = true

        return material
      }

      object.material = Array.isArray(object.material)
        ? object.material.map((material) =>
            material instanceof MeshStandardMaterial ? adjustMaterial(material) : material,
          )
        : object.material instanceof MeshStandardMaterial
          ? adjustMaterial(object.material)
          : object.material
    })

    return wheel
  }

  const instance = useMemo(() => {
    const cloned = scene.clone(true)

    cloned.traverse((object) => {
      if (!(object instanceof Mesh)) return

      const adjustMaterial = (material: MeshStandardMaterial) => {
        const copy = material.clone()

        copy.envMapIntensity = 1.2

        if (colorTexture && material.map) {
          const map = material.map.clone()

          map.source = new Source(colorTexture.image)
          map.flipY = false
          map.colorSpace = SRGBColorSpace
          map.needsUpdate = true

          copy.map = map
          copy.needsUpdate = true
        }

        return copy
      }

      object.material = Array.isArray(object.material)
        ? object.material.map((material) =>
            material instanceof MeshStandardMaterial ? adjustMaterial(material) : material,
          )
        : object.material instanceof MeshStandardMaterial
          ? adjustMaterial(object.material)
          : object.material
    })

    const wheelNames = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'] as const

    for (const name of wheelNames) {
      const anchor = cloned.getObjectByName(name)

      if (!anchor) {
        console.warn(`Missing wheel anchor: ${name}`)
        continue
      }

      const spin = new Group()
      spin.name = `${name}_Spin`

      spin.add(createWheelInstance())
      anchor.add(spin)
    }

    return cloned
  }, [
    scene,
    wheelScene,
    colorTexture,
    wheelTextures.baseColor,
    wheelTextures.normal,
    wheelTextures.roughness,
  ])

  const verticalOffset = useMemo(() => {
    const box = new Box3().setFromObject(instance)
    const size = box.getSize(new Vector3())

    return (size.y * config.scale * config.scaleCorrection[1]) / 2 - OCTANE_REST_HEIGHT_SCENE
  }, [instance, config.scale, config.scaleCorrection])

  const wheels = useMemo(() => {
    const names = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'] as const

    return names.map((name) => ({
      name,
      anchor: instance.getObjectByName(name),
      spin: instance.getObjectByName(`${name}_Spin`),
      isFront: name === 'Wheel_FL' || name === 'Wheel_FR',
    }))
  }, [instance])

  const forwardVector = useMemo(() => new Vector3(), [])
  const velocityVector = useMemo(() => new Vector3(), [])

  const quaternion = useMemo(() => {
    const [x, y, z, w] = orientation.quaternion
    return new Quaternion(x, y, z, w)
  }, [orientation])

  useFrame((_, delta) => {
    let angularSpeed = 0

    // Spatial mode supplies live refs so this reads the real current pose
    // every frame regardless of whether this component itself re-rendered
    // recently; other modes fall back to the plain props exactly as before.
    const liveVelocity = telemetryRef?.current?.velocity
    const liveQuaternion = vehicleRef?.current?.quaternion ?? quaternion

    if ((liveVelocity || velocity) && wheelRadius > 0) {
      forwardVector.set(0, 0, -1).applyQuaternion(liveQuaternion)

      if (liveVelocity) {
        velocityVector.copy(liveVelocity)
      } else {
        velocityVector.set(...(velocity as Vector3Tuple))
      }

      const forwardSpeed = velocityVector.dot(forwardVector)

      angularSpeed = forwardSpeed / wheelRadius
    }

    const liveSteering = telemetryRef?.current ? telemetryRef.current.steering : steering

    const maxSteeringAngle = MathUtils.degToRad(30)

    const targetSteering = MathUtils.clamp(liveSteering, -1, 1) * maxSteeringAngle

    for (const wheel of wheels) {
      // Wheel rolling.
      if (wheel.spin) {
        wheel.spin.rotation.z += angularSpeed * delta * simulationSpeed
      }

      // Front wheel steering.
      if (wheel.isFront && wheel.anchor) {
        wheel.anchor.rotation.y = MathUtils.damp(wheel.anchor.rotation.y, targetSteering, 15, delta)
      }
    }
  }, FRAME_PRIORITIES.VEHICLE)

  return (
    <group quaternion={quaternion}>
      <group
        name="vehicle-model-aligned"
        position={[
          config.positionOffset[0],
          verticalOffset + config.positionOffset[1],
          config.positionOffset[2],
        ]}
        rotation={[0, config.yawOffsetRad, 0]}
        scale={[
          config.scale * config.scaleCorrection[0],
          config.scale * config.scaleCorrection[1],
          config.scale * config.scaleCorrection[2],
        ]}
      >
        <Center>
          <primitive object={instance} name="vehicle-model-instance" />
        </Center>
      </group>
    </group>
  )
}

// Preload all vehicle models.
Object.values(GLTF_VEHICLE_CONFIG).forEach((config: GltfVehicleConfig) => {
  useGLTF.preload(config.url)
  useGLTF.preload(config.wheelUrl)

  useTexture.preload(config.wheelTireBaseColorUrl)
  useTexture.preload(config.wheelTireNormalUrl)
  useTexture.preload(config.wheelTireRoughnessUrl)
})
