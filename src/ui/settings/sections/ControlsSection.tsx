import { DEFAULT_GENERAL_SETTINGS } from '@/state/settings/settingsDefaults'
import { CONTROL_LIMITS, DEADZONE_LIMIT, DEADZONE_MODES } from '@/state/settings/settingsLimits'
import { GameButton } from '@/ui/components/GameButton'
import { SliderRow, ToggleRow } from '@/ui/components/fields/SettingRows'
import { useSettingInfo } from '@/ui/components/fields/settingInfo'
import { SectionHeading } from './SectionHeading'
import { MenuStepper } from '@/ui/components/MenuStepper'
import { useSettingsStore, DEFAULT_CONTROL_SETTINGS } from '@/state/settingsStore'
import { DEFAULT_BINDINGS } from '@/input/bindings'
import { useGamepad } from '@/input/gamepad'
import { applyStickResponse } from '@/input/controlResponse'
import { StickVisualizer } from '@/svg/StickVisualizer'

export function ControlsSection() {
  const bindings = useSettingsStore((s) => s.bindings)
  const deadzone = useSettingsStore((s) => s.deadzone)
  const snapshot = useGamepad(bindings, deadzone)
  const stickInfo = useSettingInfo({
    title: 'Driving stick',
    description:
      'Choose which analog stick controls steering, pitch and yaw. The other stick controls the camera.',
    defaultValue: DEFAULT_BINDINGS.stick === 'left' ? 'Left' : 'Right',
  })
  const responseInfo = useSettingInfo({
    title: 'Stick response',
    description:
      'Choose radial or axial rescaling of the analog stick. This affects driving and the effective physical threshold for directional dodges.',
    defaultValue: DEFAULT_CONTROL_SETTINGS.deadzoneMode === 'radial' ? 'Radial' : 'Axial',
  })
  const setDeadzone = useSettingsStore((s) => s.setDeadzone)
  const stick = useSettingsStore((s) => s.bindings.stick)
  const setStickSide = useSettingsStore((s) => s.setStickSide)
  const controlSettings = useSettingsStore((s) => s.controlSettings)
  const setControlSetting = useSettingsStore((s) => s.setControlSetting)

  const previewStick = snapshot.rawStick
    ? applyStickResponse(snapshot.rawStick, deadzone, controlSettings.deadzoneMode)
    : snapshot.stick

  return (
    <>
      <section>
        <SectionHeading
          title="Controller"
          description={
            snapshot.connected
              ? `Connected: ${snapshot.id}`
              : 'No gamepad detected. Keyboard and mouse are available.'
          }
        />

        <p className="mt-2 text-xs text-neutral-500">
          Steam Input: use an emulated standard gamepad or keyboard/mouse layout. Native controller
          layouts may vary.
          {snapshot.rawGamepad &&
            ` Browser mapping: ${snapshot.rawGamepad.mapping || 'non-standard'}.`}
        </p>
        <div className="game-controller-layout">
          <div className="game-stick-preview">
            <StickVisualizer x={previewStick.x} y={previewStick.y} deadzone={deadzone} />
            <small>Live stick input</small>
          </div>
          <div className="flex-1 space-y-1">
            <SliderRow
              label="Controller Deadzone"
              defaultValue={DEFAULT_GENERAL_SETTINGS.deadzone}
              description="Ignore small stick movements around the center to reduce drift."
              value={deadzone}
              {...DEADZONE_LIMIT}
              onChange={setDeadzone}
            />
            <div className="space-y-2 py-2">
              <div {...responseInfo}>
                <MenuStepper
                  label="Stick response"
                  min={0}
                  max={DEADZONE_MODES.length - 1}
                  value={DEADZONE_MODES.indexOf(controlSettings.deadzoneMode)}
                  format={(index) => (index === 0 ? 'Axial (rescaled)' : 'Radial (rescaled)')}
                  onChange={(index) => setControlSetting('deadzoneMode', DEADZONE_MODES[index]!)}
                />
              </div>
              <ToggleRow
                label="Analog throttle / brake"
                defaultValue={DEFAULT_CONTROL_SETTINGS.analogThrottle}
                checked={controlSettings.analogThrottle}
                description="Use the full trigger travel. Disable to compare with the original digital controls."
                onChange={(value) => setControlSetting('analogThrottle', value)}
              />
              {snapshot.analogThrottle && (
                <p className="text-xs text-neutral-500">
                  R2 / accelerate: {Math.round(snapshot.analogThrottle.accelerate * 100)}% · L2 /
                  reverse: {Math.round(snapshot.analogThrottle.reverse * 100)}%
                </p>
              )}
              <p className="text-xs text-neutral-500">
                Stick response affects driving only. Rescaling also changes the effective physical
                stick threshold for directional dodges; native dodge settings remain unchanged.
              </p>
            </div>
            <SliderRow
              label="Steering Sensitivity"
              defaultValue={DEFAULT_CONTROL_SETTINGS.steeringSensitivity}
              description="Scale steering input on the ground."
              value={controlSettings.steeringSensitivity}
              {...CONTROL_LIMITS.steeringSensitivity}
              onChange={(value) => setControlSetting('steeringSensitivity', value)}
            />
            <SliderRow
              label="Aerial Sensitivity"
              defaultValue={DEFAULT_CONTROL_SETTINGS.aerialSensitivity}
              description="Scale pitch and yaw input in the air."
              value={controlSettings.aerialSensitivity}
              {...CONTROL_LIMITS.aerialSensitivity}
              onChange={(value) => setControlSetting('aerialSensitivity', value)}
            />
            <SliderRow
              label="Dodge Deadzone"
              defaultValue={DEFAULT_CONTROL_SETTINGS.dodgeDeadzone}
              description="Minimum stick deflection for a directional dodge instead of a double jump."
              value={controlSettings.dodgeDeadzone}
              {...CONTROL_LIMITS.dodgeDeadzone}
              onChange={(value) => setControlSetting('dodgeDeadzone', value)}
            />

            <fieldset className="game-option-row" {...stickInfo}>
              <legend className="text-sm text-neutral-700">Pitch/yaw stick</legend>
              <div className="game-option-group">
                {(['left', 'right'] as const).map((side) => (
                  <GameButton
                    key={side}
                    type="button"
                    onClick={() => setStickSide(side)}
                    aria-pressed={stick === side}
                    className="game-option-button"
                  >
                    {side}
                  </GameButton>
                ))}
              </div>
              <p className="mt-1 text-xs text-neutral-500">
                The other stick always drives camera swivel (Camera tab).
              </p>
            </fieldset>
          </div>
        </div>
      </section>
    </>
  )
}
