import { gameplayAudioUrls } from '../audio/gameplayAudioAssets.ts'
import { MUSIC_PLAYLIST } from '../audio/MusicPlaylist.ts'
import { VEHICLE_AVAILABLE_SKINS } from '../constants/vehicleSkins.ts'

/** Graphics assets are mandatory; locally licensed audio may be absent. */
export const REQUIRED_ASSETS = [
  'environment/studio_small_03_1k.hdr',
  'models/ball/scene.glb',
  ...(['brixen', 'ryvex'] as const).flatMap((model) =>
    [
      'scene.glb',
      'wheel.glb',
      'wheels/tire-basecolor.webp',
      'wheels/tire-normal.webp',
      'wheels/tire-roughness.webp',
      ...VEHICLE_AVAILABLE_SKINS[model].map((skin) => `skins/${skin}.webp`),
    ].map((path) => `models/${model}/${path}`),
  ),
]

export const OPTIONAL_AUDIO_ASSETS = [
  ...new Set([...gameplayAudioUrls(), ...MUSIC_PLAYLIST.map((track) => track.src)]),
].map((path) => path.slice(1))

const runtimePaths = new Set([...REQUIRED_ASSETS, ...OPTIONAL_AUDIO_ASSETS])

/** Logical paths are case-sensitive and shared by dev middleware and the pack builder. */
export function isCatalogAsset(path: string): boolean {
  return path.startsWith('/') && runtimePaths.has(path.slice(1))
}
