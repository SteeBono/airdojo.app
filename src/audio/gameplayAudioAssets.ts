import { standardBoostProfile } from './BoostAudioProfiles.ts'
import { sedanProfile } from './EngineAudioProfiles.ts'
import { IMPACT_AUDIO } from './impactAudioSettings.ts'
import { MOVEMENT_SETTINGS } from './movementAudioSettings.ts'
import { WIND_SETTINGS } from './windAudioSettings.ts'

/** Match the exact URL keys used by the existing mixers. Music is streamed, not decoded here. */
export function gameplayAudioUrls(): string[] {
  const engine = sedanProfile
  const boost = standardBoostProfile
  const urls = [
    `${engine.basePath}/loops/idle.wav`,
    ...engine.rpmSamples.flatMap((rpm) => [
      `${engine.basePath}/loops/${rpm}rpm-on-load.wav`,
      `${engine.basePath}/loops/${rpm}rpm-off-load.wav`,
    ]),
    ...Object.values(engine.oneShots ?? {}).map((file) => `${engine.basePath}/one-shots/${file}`),
    ...(engine.neutralRev ? [`${engine.basePath}/${engine.neutralRev.asset}`] : []),
    ...[boost.loop, boost.start, boost.end]
      .filter((file): file is string => !!file)
      .map((file) => `${boost.basePath}/${file}`),
    ...Object.values(MOVEMENT_SETTINGS.sounds).flatMap((sound) =>
      sound.files.map((file) => `${MOVEMENT_SETTINGS.basePath}/${file}`),
    ),
    ...Object.values(IMPACT_AUDIO.sounds).map((sound) => `${IMPACT_AUDIO.basePath}/${sound.file}`),
    WIND_SETTINGS.path,
  ]
  return [...new Set(urls)]
}
