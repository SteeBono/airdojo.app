import { TARGET_OPTIONS } from '@/pages/Learn/targetOptions'
import type { RotationMode, SpeedMode } from '@/three/DynamicRotationDriver'

export type TargetMode = 'fixed' | 'changing'

interface DynamicControlsProps {
  rotationMode: RotationMode
  onRotationModeChange: (mode: RotationMode) => void
  rollRateDegPerSec: number
  onRollRateChange: (value: number) => void
  rollDirection: 1 | -1
  onRollDirectionChange: (direction: 1 | -1) => void
  speedMode: SpeedMode
  onSpeedModeChange: (mode: SpeedMode) => void
  onStep: () => void
  targetIndex: number
  onTargetIndexChange: (index: number) => void
  targetMode: TargetMode
  onTargetModeChange: (mode: TargetMode) => void
  running: boolean
  onToggleRunning: () => void
  onReset: () => void
}

const MIN_ROLL_RATE_DEG_PER_SEC = 5

const REALISTIC_ROLL_RATE_DEG_PER_SEC = Math.round(5.5 * (180 / Math.PI))
const MAX_ROLL_RATE_DEG_PER_SEC = REALISTIC_ROLL_RATE_DEG_PER_SEC + 5

const SPEED_PRESETS: { label: string; value: number }[] = [
  { label: 'Very slow', value: 10 },
  { label: 'Slow', value: 20 },
  { label: 'Medium', value: 60 },
  { label: 'Fast', value: 120 },
  { label: 'Realistic', value: REALISTIC_ROLL_RATE_DEG_PER_SEC },
]

const ROTATION_MODES: { value: RotationMode; label: string }[] = [
  { value: 'continuous', label: 'Continuous' },
  { value: 'random-jumps', label: 'Random jumps' },
  { value: 'step', label: 'Step' },
]

function toggleClass(active: boolean): string {
  return `rounded-md border px-2.5 py-1 text-xs ${
    active ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-300 text-neutral-700'
  }`
}

export function DynamicControls({
  rotationMode,
  onRotationModeChange,
  rollRateDegPerSec,
  onRollRateChange,
  rollDirection,
  onRollDirectionChange,
  speedMode,
  onSpeedModeChange,
  onStep,
  targetIndex,
  onTargetIndexChange,
  targetMode,
  onTargetModeChange,
  running,
  onToggleRunning,
  onReset,
}: DynamicControlsProps) {
  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="text-sm text-neutral-700">Rotation</legend>
        <div className="mt-2 flex gap-2">
          {ROTATION_MODES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => onRotationModeChange(option.value)}
              aria-pressed={rotationMode === option.value}
              className={toggleClass(rotationMode === option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm text-neutral-700">Direction (Air Roll Left/Right)</legend>
        <div className="mt-2 flex gap-2">
          {([-1, 1] as const).map((direction) => (
            <button
              key={direction}
              type="button"
              onClick={() => onRollDirectionChange(direction)}
              aria-pressed={rollDirection === direction}
              className={toggleClass(rollDirection === direction)}
            >
              {direction === -1 ? 'Left' : 'Right'}
            </button>
          ))}
        </div>
      </fieldset>

      {rotationMode === 'step' ? (
        <button
          type="button"
          onClick={onStep}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700"
        >
          Step
        </button>
      ) : (
        <>
          {rotationMode === 'continuous' && (
            <fieldset>
              <legend className="text-sm text-neutral-700">Speed</legend>
              <div className="mt-2 flex gap-2">
                {(['constant', 'variable'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => onSpeedModeChange(option)}
                    aria-pressed={speedMode === option}
                    className={`capitalize ${toggleClass(speedMode === option)}`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <label className="block text-sm text-neutral-700">
            <span className="flex items-center justify-between">
              <span>{rotationMode === 'random-jumps' ? 'Jump interval' : 'Rotation speed'}</span>
              <strong>
                {rollRateDegPerSec}
                {rotationMode === 'random-jumps' ? 's' : '°/s'}
              </strong>
            </span>
            <input
              type="range"
              min={rotationMode === 'random-jumps' ? 1 : MIN_ROLL_RATE_DEG_PER_SEC}
              max={rotationMode === 'random-jumps' ? 10 : MAX_ROLL_RATE_DEG_PER_SEC}
              value={rollRateDegPerSec}
              onChange={(e) => onRollRateChange(Number(e.target.value))}
              className="mt-1 w-full"
              aria-label={rotationMode === 'random-jumps' ? 'Jump interval' : 'Rotation speed'}
            />
          </label>

          {rotationMode === 'continuous' && (
            <div className="flex flex-wrap gap-2">
              {SPEED_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onRollRateChange(preset.value)}
                  className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs text-neutral-700"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      <fieldset>
        <legend className="text-sm text-neutral-700">Target</legend>
        <div className="mt-2 flex gap-2">
          {(['fixed', 'changing'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => onTargetModeChange(option)}
              aria-pressed={targetMode === option}
              className={`capitalize ${toggleClass(targetMode === option)}`}
            >
              {option}
            </button>
          ))}
        </div>
        {targetMode === 'fixed' && (
          <div className="mt-2 flex gap-2">
            {TARGET_OPTIONS.map((option, i) => (
              <button
                key={option.label}
                type="button"
                onClick={() => onTargetIndexChange(i)}
                aria-pressed={targetIndex === i}
                className={toggleClass(targetIndex === i)}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
        {targetMode === 'changing' && (
          <p className="mt-2 text-xs text-neutral-500">
            Cycles through Up/Down/Left/Right automatically while running.
          </p>
        )}
      </fieldset>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onToggleRunning}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700"
        >
          {running ? 'Pause' : 'Resume'}
        </button>
        <button
          type="button"
          onClick={onReset}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700"
        >
          Reset
        </button>
      </div>
    </div>
  )
}
