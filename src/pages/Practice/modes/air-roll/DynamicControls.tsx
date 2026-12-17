import { GameButton } from '@/ui/components/GameButton'
import { SliderRow } from '@/ui/components/fields/SettingRows'
import { TARGET_OPTIONS } from '@/engine/targetOptions'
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
      <fieldset className="game-option-row">
        <legend className="text-sm text-neutral-700">Rotation</legend>
        <div className="game-option-group">
          {ROTATION_MODES.map((option) => (
            <GameButton
              key={option.value}
              type="button"
              onClick={() => onRotationModeChange(option.value)}
              aria-pressed={rotationMode === option.value}
            >
              {option.label}
            </GameButton>
          ))}
        </div>
      </fieldset>

      <fieldset className="game-option-row">
        <legend className="text-sm text-neutral-700">Direction (Air Roll Left/Right)</legend>
        <div className="game-option-group">
          {([-1, 1] as const).map((direction) => (
            <GameButton
              key={direction}
              type="button"
              onClick={() => onRollDirectionChange(direction)}
              aria-pressed={rollDirection === direction}
            >
              {direction === -1 ? 'Left' : 'Right'}
            </GameButton>
          ))}
        </div>
      </fieldset>

      {rotationMode === 'step' ? (
        <GameButton type="button" onClick={onStep}>
          Step
        </GameButton>
      ) : (
        <>
          {rotationMode === 'continuous' && (
            <fieldset className="game-option-row">
              <legend className="text-sm text-neutral-700">Speed</legend>
              <div className="game-option-group">
                {(['constant', 'variable'] as const).map((option) => (
                  <GameButton
                    key={option}
                    type="button"
                    onClick={() => onSpeedModeChange(option)}
                    aria-pressed={speedMode === option}
                    className="capitalize"
                  >
                    {option}
                  </GameButton>
                ))}
              </div>
            </fieldset>
          )}

          <SliderRow
            label={rotationMode === 'random-jumps' ? 'Jump interval' : 'Rotation speed'}
            min={rotationMode === 'random-jumps' ? 1 : MIN_ROLL_RATE_DEG_PER_SEC}
            max={rotationMode === 'random-jumps' ? 10 : MAX_ROLL_RATE_DEG_PER_SEC}
            step={1}
            value={rollRateDegPerSec}
            format={(value) => `${value}${rotationMode === 'random-jumps' ? ' s' : '°/s'}`}
            onChange={onRollRateChange}
          />

          {rotationMode === 'continuous' && (
            <div className="game-option-group">
              {SPEED_PRESETS.map((preset) => (
                <GameButton
                  key={preset.label}
                  type="button"
                  aria-pressed={rollRateDegPerSec === preset.value}
                  onClick={() => onRollRateChange(preset.value)}
                >
                  {preset.label}
                </GameButton>
              ))}
            </div>
          )}
        </>
      )}

      <fieldset className="game-option-row">
        <legend className="text-sm text-neutral-700">Target</legend>
        <div className="game-option-group">
          {(['fixed', 'changing'] as const).map((option) => (
            <GameButton
              key={option}
              type="button"
              onClick={() => onTargetModeChange(option)}
              aria-pressed={targetMode === option}
              className="capitalize"
            >
              {option}
            </GameButton>
          ))}
        </div>
        {targetMode === 'fixed' && (
          <div className="game-option-group">
            {TARGET_OPTIONS.map((option, i) => (
              <GameButton
                key={option.label}
                type="button"
                onClick={() => onTargetIndexChange(i)}
                aria-pressed={targetIndex === i}
              >
                {option.label}
              </GameButton>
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
        <GameButton type="button" onClick={onToggleRunning}>
          {running ? 'Pause' : 'Resume'}
        </GameButton>
        <GameButton type="button" onClick={onReset}>
          Reset
        </GameButton>
      </div>
    </div>
  )
}
