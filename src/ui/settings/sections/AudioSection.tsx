import { VOLUME_LIMIT, type KeysOfType } from '@/state/settings/settingsLimits'
import { GameButton } from '@/ui/components/GameButton'
import { SliderRow, ToggleRow } from '@/ui/components/fields/SettingRows'
import { SectionHeading } from './SectionHeading'
import { useSettingsStore, DEFAULT_AUDIO_SETTINGS, type AudioSettings } from '@/state/settingsStore'

const AUDIO_VOLUME_ROWS = [
  { key: 'masterVolume', label: 'Master Volume' },
  { key: 'engineVolume', label: 'Engine' },
  { key: 'boostVolume', label: 'Boost' },
  { key: 'windVolume', label: 'Wind' },
  { key: 'movementVolume', label: 'Movement Effects' },
  { key: 'musicVolume', label: 'Music' },
  { key: 'menuVolume', label: 'Menu sound effects' },
] as const satisfies readonly {
  key: KeysOfType<AudioSettings, number>
  label: string
}[]

export function AudioSection() {
  const audio = useSettingsStore((s) => s.audioSettings)
  const setAudio = useSettingsStore((s) => s.setAudioSetting)
  const resetAudio = useSettingsStore((s) => s.resetAudioSettings)

  return (
    <section>
      <SectionHeading
        title="Audio"
        description="Adjust music and vehicle sound effects independently."
      />
      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-neutral-700">Volume</legend>
        {AUDIO_VOLUME_ROWS.map(({ key, label }) => (
          <SliderRow
            key={key}
            label={label}
            value={audio[key]}
            defaultValue={DEFAULT_AUDIO_SETTINGS[key]}
            {...VOLUME_LIMIT}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(value) => setAudio(key, value)}
          />
        ))}
      </fieldset>
      <div className="mt-4 border-t border-neutral-200 pt-4">
        <ToggleRow
          label="Background music"
          checked={audio.musicEnabled}
          defaultValue={DEFAULT_AUDIO_SETTINGS.musicEnabled}
          description="Keep music playing while navigating and training."
          onChange={(value) => setAudio('musicEnabled', value)}
        />
        <ToggleRow
          label="Shuffle music"
          checked={audio.shuffleMusic}
          defaultValue={DEFAULT_AUDIO_SETTINGS.shuffleMusic}
          onChange={(value) => setAudio('shuffleMusic', value)}
        />
      </div>
      <GameButton onClick={resetAudio} className="mt-4">
        Reset Audio Settings
      </GameButton>
    </section>
  )
}
