import { resolveAssetUrl } from '@/assets/assetResolver'
import { Suspense, useLayoutEffect } from 'react'
import { Center, Environment, OrbitControls } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { PerspectiveCamera } from 'three'
import type { VehicleSkin } from '@/constants/vehicleSkins'
import type { Orientation } from '@/engine/types'
import { useSettingsStore, type VehicleModelId } from '@/state/settingsStore'
import { GameCanvas } from '@/three/GameCanvas'
import { VehicleModel } from '@/three/VehicleModel'
import { VehicleModelGltf } from '@/three/VehicleModelGltf'

const IDENTITY: Orientation = { quaternion: [0, 0, 0, 1] }

/** Keep the vehicle in the unobstructed part of the full-size desktop canvas. */
function GarageComposition() {
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)

  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || !size.width || !size.height) return

    const panelWidth = Math.min(400, Math.max(288, size.width * 0.29))
    const offset = size.width > 900 ? (panelWidth + 32) / 2 : 0
    camera.setViewOffset(size.width, size.height, offset, 0, size.width, size.height)

    return () => camera.clearViewOffset()
  }, [camera, size.width, size.height])

  return null
}

function ShowroomPlatform() {
  return (
    <group>
      <mesh position={[0, -0.12, 0]}>
        <cylinderGeometry args={[2.65, 2.75, 0.24, 96]} />
        <meshStandardMaterial color="#172737" metalness={0.6} roughness={0.52} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <ringGeometry args={[2.35, 2.39, 96]} />
        <meshBasicMaterial color="#38bdf8" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.25, 0]}>
        <planeGeometry args={[100, 100]} />
        <meshStandardMaterial color="#0b1422" roughness={0.9} />
      </mesh>
    </group>
  )
}

export interface GarageSceneProps {
  model: VehicleModelId
  skin: VehicleSkin
  rotating: boolean
}

/** Visual-only showroom. No RocketSim world, gameplay loop, or input gate. */
export function GarageScene({ model, skin, rotating }: GarageSceneProps) {
  const reducedMotion = useSettingsStore((state) => state.reducedMotion)

  const ultraLight = useSettingsStore((state) => state.videoSettings.ultraLight)

  return (
    <GameCanvas
      maxRenderFps={30}
      camera={{ position: [3.9, 2.25, -4.8], fov: 38, near: 0.1, far: 120 }}
      dpr={[1, 1.5]}
    >
      <color attach="background" args={['#0b1422']} />
      <fog attach="fog" args={['#0b1422', 12, 38]} />
      <GarageComposition />
      <ambientLight intensity={1.15} />
      <directionalLight position={[4, 6, -5]} intensity={3} />
      <directionalLight position={[-5, 3, 4]} color="#83c9ff" intensity={2} />
      <directionalLight position={[3, 2, 6]} color="#ffba83" intensity={0.85} />
      <ShowroomPlatform />
      <Suspense fallback={null}>
        {!ultraLight && (
          <Environment
            files={resolveAssetUrl('/environment/studio_small_03_1k.hdr')}
            background={false}
            environmentIntensity={0.8}
          />
        )}
        <Center key={model} top position={[0, 0.03, 0]}>
          {model === 'procedural' ? (
            <VehicleModel orientation={IDENTITY} />
          ) : (
            <VehicleModelGltf modelId={model} skin={skin} orientation={IDENTITY} />
          )}
        </Center>
      </Suspense>
      <OrbitControls
        target={[0, 0.65, 0]}
        autoRotate={rotating && !reducedMotion}
        autoRotateSpeed={0.8}
        enablePan={false}
        enableDamping
        minDistance={4.5}
        maxDistance={10}
        minPolarAngle={Math.PI / 6}
        maxPolarAngle={Math.PI / 2.05}
      />
    </GameCanvas>
  )
}
