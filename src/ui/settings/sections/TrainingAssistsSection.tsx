import { formatKeyboardBinding } from '@/input/keyboardBinding'
import { DEFAULT_TRAINING_ASSISTS } from '@/state/settings/settingsDefaults'
import { TRAINING_ASSIST_LIMITS } from '@/state/settings/settingsLimits'
import { useSettingsStore } from '@/state/settingsStore'
import { useControllerId } from '@/input/gamepadIdentity'
import { GameButton } from '@/ui/components/GameButton'
import { SliderRow, ToggleRow } from '@/ui/components/fields/SettingRows'
import { gamepadBindingLabel } from './bindingRows'
import { SectionHeading } from './SectionHeading'

const predictions = [
  ['ball', 'Ball trajectory', 'Orange dots show ball motion without future car touches.'],
  [
    'interception',
    'Interception prediction',
    'Green marks the contact and subsequent ball path with current inputs.',
  ],
  ['shot', 'Shot prediction', 'Predict a goal (yellow) or own goal (red). You defend blue.'],
] as const

export function TrainingAssistControls() {
  const settings = useSettingsStore((s) => s.trainingAssists)
  const set = useSettingsStore((s) => s.setTrainingAssists)
  const bindings = useSettingsStore((s) => s.bindings)
  const id = useControllerId()
  const keyboard = formatKeyboardBinding(bindings.keyboardButtons.trainingAssists)
  const pad = gamepadBindingLabel(bindings.buttons.trainingAssists, id)
  const selected =
    settings.ball || settings.vehicle !== 'off' || settings.interception || settings.shot
  return (
    <>
      <ToggleRow
        label="Show training assists"
        defaultValue={false}
        checked={settings.enabled}
        description={`${keyboard} / ${pad} · ${selected ? 'Show or hide selected predictions.' : 'Start with ball and current input paths.'}`}
        onChange={(enabled) => set({ enabled })}
      />
      {predictions.map(([key, label, description]) => (
        <ToggleRow
          key={key}
          label={label}
          description={description}
          defaultValue={false}
          checked={settings[key]}
          onChange={(value) => set({ [key]: value, ...(value ? { enabled: true } : {}) })}
        />
      ))}
      <div className="flex flex-col gap-2 py-2">
        <span className="font-semibold">Vehicle trajectory</span>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Vehicle trajectory">
          {(
            [
              ['off', 'Off'],
              ['passive', 'Passive'],
              ['current', 'Current input'],
              ['comparison', 'Comparison'],
            ] as const
          ).map(([value, label]) => (
            <GameButton
              key={value}
              aria-pressed={settings.vehicle === value}
              variant={settings.vehicle === value ? 'primary' : 'secondary'}
              onClick={() => set({ vehicle: value, ...(value === 'off' ? {} : { enabled: true }) })}
            >
              {label}
            </GameButton>
          ))}
        </div>
        <p className="text-xs text-neutral-500">
          White shows neutral controls. Cyan holds current inputs. Both ignore future touches and
          boost pickups.
        </p>
      </div>
    </>
  )
}

export function TrainingAssistsSection() {
  const settings = useSettingsStore((s) => s.trainingAssists)
  const set = useSettingsStore((s) => s.setTrainingAssists)
  return (
    <section>
      <SectionHeading
        title="Training Assists"
        description="Free Play predictions use simulated time and update as you drive."
      />
      <div className="mt-4 space-y-1">
        <TrainingAssistControls />
        {(
          [
            ['ballSeconds', 'Ball trajectory duration'],
            ['vehicleSeconds', 'Vehicle, interception and shot duration'],
            ['opacity', 'Indicator opacity'],
            ['size', 'Indicator size'],
          ] as const
        ).map(([key, label]) => (
          <SliderRow
            key={key}
            label={label}
            {...TRAINING_ASSIST_LIMITS[key]}
            value={settings[key]}
            defaultValue={DEFAULT_TRAINING_ASSISTS[key]}
            onChange={(value) => set({ [key]: value })}
            format={(value) =>
              key.endsWith('Seconds') ? `${value} s` : `${Math.round(value * 100)}%`
            }
          />
        ))}
        <GameButton onClick={() => set(DEFAULT_TRAINING_ASSISTS)}>
          Reset training assists
        </GameButton>
      </div>
    </section>
  )
}
