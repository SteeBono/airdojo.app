import { resolveAssetUrl } from '@/assets/assetResolver'
import { SpatialAudioListener } from './SpatialAudioListener'
import type { ReactNode } from 'react'
import { GameCanvas } from './GameCanvas'
import { useSettingsStore } from '@/state/settingsStore'
import { CameraRig, type CameraPreset } from './CameraRig'
import { SkyDome, DEFAULT_SKY_COLORS } from './SkyDome'
import { DistantLandmarks } from './DistantLandmarks'
import { ReflectiveFloor } from './ReflectiveFloor'
import { Environment } from '@react-three/drei'
import { ScenePreparationContext, type ScenePreparationRequest } from './scenePreparationContext'

interface SceneProps {
  cameraPreset?: CameraPreset
  children?: ReactNode
  /** Indoor arena owns its floor and walls. */
  indoor?: boolean
  preparation?: ScenePreparationRequest
  preparing?: boolean
  /** Undefined for non-gameplay scenes; false while gameplay is paused. */
  adaptiveActive?: boolean
  onContextLossChange?: (lost: boolean) => void
}

/**
 * Scene-unit far clipping plane. Was `100` — far too shallow for Extended
 * Native Arena Support's large courses (100 scene units ≈ 4,545uu at
 * `UU_TO_SCENE`, i.e. geometry at the task's own X=10,000+ test coordinates
 * would have been silently clipped) and too shallow to even render
 * `SkyDome`'s own dome radius. `near` stays `0.1` — the far/near ratio
 * (30,000:1) is on the high side but still within normal depth-buffer
 * precision for a scene whose near-field detail (the vehicle) is what
 * actually needs precision; distant sky/landmarks don't.
 */
const FAR_CLIP_SCENE_UNITS = 3000

export function Scene({
  cameraPreset = 'rear',
  children,
  indoor = false,
  preparation,
  preparing = false,
  adaptiveActive,
  onContextLossChange,
}: SceneProps) {
  const environmentQuality = useSettingsStore((s) => s.environmentQuality)
  const ultraLight = useSettingsStore((s) => s.videoSettings.ultraLight)
  const showDecorations = !ultraLight && environmentQuality !== 'minimal'
  const showShadows = !ultraLight && environmentQuality === 'enhanced'
  const dpr: number | [number, number] =
    environmentQuality === 'minimal' ? 1 : environmentQuality === 'standard' ? [1, 1.25] : [1, 2]

  return (
    <GameCanvas
      shadows={showShadows}
      onContextLossChange={onContextLossChange}
      adaptiveActive={adaptiveActive === undefined ? undefined : adaptiveActive && !preparing}
      frameloop={preparing ? 'never' : 'always'}
      camera={{
        position: [0, 1.4, 8],
        fov: 50,
        near: 0.1,
        far: FAR_CLIP_SCENE_UNITS,
      }}
      dpr={dpr}
    >
      {!indoor && showDecorations && (
        <fogExp2 attach="fog" args={[DEFAULT_SKY_COLORS.horizon, 0.0012]} />
      )}
      {!indoor && <SkyDome />}
      {indoor && <color attach="background" args={['#111827']} />}
      {/* Hemisphere sky/ground tints matched to the new sky/floor palette (was flat white sky over a
          light floor) so ambient lighting reads as coming from the same sky the player actually sees
          and bouncing off the same dark floor beneath them. */}

      {showDecorations && (
        <Environment
          files={resolveAssetUrl('/environment/studio_small_03_1k.hdr')}
          background={false}
          environmentIntensity={0.4}
        />
      )}

      <ambientLight intensity={0.25} />

      <hemisphereLight args={['#ffffff', '#64748b', 0.6]} />

      <directionalLight position={[10, 20, -10]} intensity={1.5} />

      <directionalLight position={[-5, 8, 10]} intensity={0.6} />

      <CameraRig preset={cameraPreset} />
      <SpatialAudioListener />
      {!indoor && <ReflectiveFloor reflective={showDecorations} highQuality={showShadows} />}
      {!indoor && showDecorations && <DistantLandmarks />}
      <ScenePreparationContext.Provider value={preparation}>
        {children}
      </ScenePreparationContext.Provider>
    </GameCanvas>
  )
}
