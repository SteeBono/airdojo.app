import { resolveAssetUrl } from '@/assets/assetResolver'
import type { ReactNode } from 'react'
import { useEnvironment, useGLTF } from '@react-three/drei'
import { useLoader } from '@react-three/fiber'
import { TextureLoader } from 'three'
import { BALL_MODEL_URL } from '@/three/BallModelGltf'
import { GLTF_VEHICLE_CONFIG, type GltfVehicleId } from '@/three/VehicleModelGltf'
import { useSettingsStore } from '@/state/settingsStore'

function wheelTextures(model: GltfVehicleId): string[] {
  const config = GLTF_VEHICLE_CONFIG[model]
  return [
    config.wheelTireBaseColorUrl,
    config.wheelTireNormalUrl,
    config.wheelTireRoughnessUrl,
  ].map(resolveAssetUrl)
}

function skinTexture(): string | null {
  const { vehicleModel, vehicleSkin } = useSettingsStore.getState()
  return vehicleModel === 'procedural'
    ? null
    : `${GLTF_VEHICLE_CONFIG[vehicleModel].colorsPath}/${vehicleSkin}.webp`
}

/** Start all requests together; read the same loader keys as the actual scenes. */
export function startModelWarmup(): void {
  useGLTF.preload(resolveAssetUrl(BALL_MODEL_URL))
  useEnvironment.preload({ files: resolveAssetUrl('/environment/studio_small_03_1k.hdr') })
  for (const model of Object.keys(GLTF_VEHICLE_CONFIG) as GltfVehicleId[]) {
    const config = GLTF_VEHICLE_CONFIG[model]
    useGLTF.preload(resolveAssetUrl(config.url))
    useGLTF.preload(resolveAssetUrl(config.wheelUrl))
    useLoader.preload(TextureLoader, wheelTextures(model))
  }
  const skin = skinTexture()
  if (skin) useLoader.preload(TextureLoader, resolveAssetUrl(skin))
}

function WarmVehicle({ model }: { model: GltfVehicleId }) {
  const config = GLTF_VEHICLE_CONFIG[model]
  useGLTF(resolveAssetUrl(config.url))
  useGLTF(resolveAssetUrl(config.wheelUrl))
  useLoader(TextureLoader, wheelTextures(model))
  return null
}

function WarmSkin({ url }: { url: string }) {
  useLoader(TextureLoader, resolveAssetUrl(url))
  return null
}

/** Suspends until the models have decoded, without creating a WebGL renderer. */
export function ModelWarmup({ children }: { children: ReactNode }) {
  useGLTF(resolveAssetUrl(BALL_MODEL_URL))
  const skin = skinTexture()
  return (
    <>
      <WarmVehicle model="brixen" />
      <WarmVehicle model="ryvex" />
      {skin && <WarmSkin url={skin} />}
      {children}
    </>
  )
}
