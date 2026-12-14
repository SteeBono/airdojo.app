import { useSettingsStore } from '@/state/settingsStore'
import { MenuStepper } from './MenuStepper'

export function SimulationSpeedControl() {
  const speed = useSettingsStore((s) => s.practiceSettings.simulationSpeed)
  const setPracticeSetting = useSettingsStore((s) => s.setPracticeSetting)
  return (
    <div className="space-y-2">
      <MenuStepper
        label="Simulation speed"
        min={5}
        max={40}
        value={Math.round(speed * 20)}
        format={(value) => `${value * 5}%`}
        onChange={(value) => setPracticeSetting('simulationSpeed', value / 20)}
      />
      <div className="grid grid-cols-6 gap-1">
        {[0.25, 0.5, 0.75, 1, 1.5, 2].map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={speed === value}
            onClick={() => setPracticeSetting('simulationSpeed', value)}
            className={`rounded-md border px-1 py-1 text-[11px] ${speed === value ? 'border-blue-600 bg-blue-600 text-white' : 'border-neutral-200 hover:bg-neutral-50'}`}
          >
            {Math.round(value * 100)}%
          </button>
        ))}
      </div>
    </div>
  )
}
