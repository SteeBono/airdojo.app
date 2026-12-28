import { GoalReplayControl } from './GoalReplayControl'
import { PRACTICE_LIMITS, FALL_RECOVERY_MODES } from '@/state/settings/settingsLimits'
import { SliderRow, ToggleRow } from '@/ui/components/fields/SettingRows'
import { useSettingInfo } from '@/ui/components/fields/settingInfo'
import { SectionHeading } from './SectionHeading'
import { MenuStepper } from '@/ui/components/MenuStepper'
import { SimulationSpeedControl } from '@/ui/session/SimulationSpeedControl'
import { useSettingsStore, DEFAULT_PRACTICE_SETTINGS } from '@/state/settingsStore'

const FALL_RECOVERY_LABELS = {
  ask: 'Ask after falling',
  automatic: 'Automatic respawn',
  manual: 'Manual only',
} as const
const FALL_RECOVERY_OPTIONS = FALL_RECOVERY_MODES.map((value) => ({
  value,
  label: FALL_RECOVERY_LABELS[value],
}))

export function PracticeSection() {
  const practiceSettings = useSettingsStore((s) => s.practiceSettings)
  const setPracticeSetting = useSettingsStore((s) => s.setPracticeSetting)
  const recoveryInfo = useSettingInfo({
    title: 'Rings: Fall Recovery',
    description: 'Choose whether to ask, automatically respawn, or recover manually after a fall.',
    defaultValue: FALL_RECOVERY_OPTIONS.find(
      (option) => option.value === DEFAULT_PRACTICE_SETTINGS.fallRecoveryMode,
    )?.label,
  })

  return (
    <section>
      <SectionHeading title="Practice" description="Scoped to the Practice page only." />
      <div className="mt-4 space-y-1">
        <ToggleRow
          label="Infinite Boost"
          description="Disables boost consumption without affecting boost acceleration or vehicle physics."
          checked={practiceSettings.infiniteBoost}
          defaultValue={DEFAULT_PRACTICE_SETTINGS.infiniteBoost}
          onChange={(value) => setPracticeSetting('infiniteBoost', value)}
        />
        <ToggleRow
          label="Restore Boost on Respawn"
          checked={practiceSettings.restoreBoostOnRespawn}
          defaultValue={DEFAULT_PRACTICE_SETTINGS.restoreBoostOnRespawn}
          onChange={(value) => setPracticeSetting('restoreBoostOnRespawn', value)}
        />
        <ToggleRow
          label="Automatic Respawn on Fall (Spatial)"
          checked={practiceSettings.autoRespawnOnFall}
          defaultValue={DEFAULT_PRACTICE_SETTINGS.autoRespawnOnFall}
          onChange={(value) => setPracticeSetting('autoRespawnOnFall', value)}
        />
        <div {...recoveryInfo}>
          <MenuStepper
            label="Rings: Fall Recovery"
            min={0}
            max={FALL_RECOVERY_OPTIONS.length - 1}
            value={FALL_RECOVERY_OPTIONS.findIndex(
              (option) => option.value === practiceSettings.fallRecoveryMode,
            )}
            format={(index) => FALL_RECOVERY_OPTIONS[index]!.label}
            onChange={(index) =>
              setPracticeSetting('fallRecoveryMode', FALL_RECOVERY_OPTIONS[index]!.value)
            }
          />
        </div>
        {practiceSettings.fallRecoveryMode !== 'manual' && (
          <SliderRow
            label="Rings: Fall Recovery Delay"
            description="Delay before the selected automatic or prompted recovery behavior."
            value={practiceSettings.fallRecoveryDelaySec}
            defaultValue={DEFAULT_PRACTICE_SETTINGS.fallRecoveryDelaySec}
            {...PRACTICE_LIMITS.fallRecoveryDelaySec}
            format={(v) => `${v} s`}
            onChange={(value) => setPracticeSetting('fallRecoveryDelaySec', value)}
          />
        )}
        <ToggleRow
          label="Show Timer"
          checked={practiceSettings.showTimer}
          defaultValue={DEFAULT_PRACTICE_SETTINGS.showTimer}
          onChange={(value) => setPracticeSetting('showTimer', value)}
        />
        <ToggleRow
          label="Show Checkpoints"
          checked={practiceSettings.showCheckpoints}
          defaultValue={DEFAULT_PRACTICE_SETTINGS.showCheckpoints}
          onChange={(value) => setPracticeSetting('showCheckpoints', value)}
        />
        <ToggleRow
          label="Show Trajectory"
          checked={practiceSettings.showTrajectory}
          defaultValue={DEFAULT_PRACTICE_SETTINGS.showTrajectory}
          onChange={(value) => setPracticeSetting('showTrajectory', value)}
        />
        <SimulationSpeedControl />
      </div>
      <section className="mt-6 space-y-1" aria-label="Arena Free Play">
        <SectionHeading title="Arena Free Play" />
        <GoalReplayControl />
      </section>
    </section>
  )
}
