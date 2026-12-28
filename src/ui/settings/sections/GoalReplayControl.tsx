import { PRACTICE_LIMITS } from '@/state/settings/settingsLimits'
import { DEFAULT_PRACTICE_SETTINGS, useSettingsStore } from '@/state/settingsStore'
import { SliderRow, ToggleRow } from '@/ui/components/fields/SettingRows'

export function GoalReplayControl() {
  const enabled = useSettingsStore((s) => s.practiceSettings.goalReplayEnabled)
  const seconds = useSettingsStore((s) => s.practiceSettings.goalReplaySeconds)
  const delay = useSettingsStore((s) => s.practiceSettings.goalReplayDelay)
  const set = useSettingsStore((s) => s.setPracticeSetting)
  return (
    <>
      <ToggleRow
        label="Goals and replays"
        description="Enable explosions and replays. When off, Free Play continues through goals. Drills still score the attempt."
        checked={enabled}
        defaultValue={DEFAULT_PRACTICE_SETTINGS.goalReplayEnabled}
        onChange={(v) => set('goalReplayEnabled', v)}
      />
      {enabled && (
        <>
          <SliderRow
            label="Goal replay"
            description="Replay the last seconds before goals and own goals in Free Play and arena drills."
            {...PRACTICE_LIMITS.goalReplaySeconds}
            value={seconds}
            defaultValue={DEFAULT_PRACTICE_SETTINGS.goalReplaySeconds}
            format={(v) => `${v} s`}
            onChange={(v) => set('goalReplaySeconds', v)}
          />

          <SliderRow
            label="Replay delay"
            description="Time between the goal explosion and replay. Instant shows the explosion in the replay only."
            {...PRACTICE_LIMITS.goalReplayDelay}
            value={delay}
            defaultValue={DEFAULT_PRACTICE_SETTINGS.goalReplayDelay}
            format={(v) => (v ? `${v} s` : 'Instant')}
            onChange={(v) => set('goalReplayDelay', v)}
          />
        </>
      )}
    </>
  )
}
