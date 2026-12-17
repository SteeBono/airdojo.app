import { PRACTICE_LIMITS } from '@/state/settings/settingsLimits'
import { useSettingsStore, DEFAULT_PRACTICE_SETTINGS } from '@/state/settingsStore'
import { SliderRow } from '@/ui/components/fields/SettingRows'
import { GameButton } from '@/ui/components/GameButton'

const SPEED_PRESETS = [0.25, 0.5, 0.75, 1, 1.5, 2] as const
const formatSpeed = (value: number) => `${Math.round(value * 100)}%`

export function SimulationSpeedControl() {
  const speed = useSettingsStore((s) => s.practiceSettings.simulationSpeed)
  const setPracticeSetting = useSettingsStore((s) => s.setPracticeSetting)
  const changeSpeed = (value: number) => setPracticeSetting('simulationSpeed', value)

  return (
    <div className="game-speed-control">
      <SliderRow
        label="Simulation speed"
        description="Scales simulation time without changing the fixed physics tick rate."
        value={speed}
        defaultValue={DEFAULT_PRACTICE_SETTINGS.simulationSpeed}
        {...PRACTICE_LIMITS.simulationSpeed}
        format={formatSpeed}
        onChange={changeSpeed}
      />
      <div className="game-speed-presets" role="group" aria-label="Simulation speed presets">
        {SPEED_PRESETS.map((value) => (
          <GameButton key={value} aria-pressed={speed === value} onClick={() => changeSpeed(value)}>
            {formatSpeed(value)}
          </GameButton>
        ))}
      </div>
    </div>
  )
}
