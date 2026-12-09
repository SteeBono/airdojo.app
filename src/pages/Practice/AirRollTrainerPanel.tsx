import { DifficultySelector } from '@/pages/Training/DifficultySelector'
import { DynamicControls } from '@/pages/Training/DynamicControls'
import type { AirRollTrainingModeState } from './modes/useAirRollTrainingMode'

interface AirRollTrainerPanelProps {
  state: AirRollTrainingModeState
}

/** Air Roll Training's Options-panel content: sub-mode tabs plus
 * static/dynamic-specific controls, slotted into Practice's shared pause menu
 * the same way `SpatialStats`/`DodgeTrainerPanel`/`NativeCourseStats` are. */
export function AirRollTrainerPanel({ state }: AirRollTrainerPanelProps) {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-neutral-600">
        {state.subMode === 'static'
          ? "Read the vehicle's orientation, then move the stick toward the highlighted target direction and release."
          : 'The vehicle keeps rolling; continuously adjust the stick to track the recommended input as the orientation changes.'}
      </p>

      <div data-pad-tabs className="flex gap-2">
        {(['static', 'dynamic'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => state.setSubMode(m)}
            aria-pressed={state.subMode === m}
            className={`rounded-md border px-3 py-1.5 text-sm capitalize ${
              state.subMode === m
                ? 'border-neutral-900 bg-neutral-900 text-white'
                : 'border-neutral-300 text-neutral-700'
            }`}
          >
            {m}
          </button>
        ))}
      </div>

      {state.subMode === 'static' ? (
        <div className="flex flex-wrap items-end gap-4">
          <DifficultySelector value={state.difficulty} onChange={state.handleDifficultyChange} />
          <label className="flex items-center gap-2 pb-0.5 text-sm text-neutral-700">
            <input
              type="checkbox"
              checked={state.adaptiveMode}
              onChange={(e) => state.setAdaptiveMode(e.target.checked)}
            />
            Adaptive mode
          </label>
          {state.adaptiveMode && (
            <p className="w-full text-xs text-neutral-500">
              Difficulty and target selection adjust automatically from your recent accuracy; manual
              difficulty changes above still work as a starting point.
            </p>
          )}
        </div>
      ) : (
        <DynamicControls
          rotationMode={state.rotationMode}
          onRotationModeChange={state.handleRotationModeChange}
          rollRateDegPerSec={state.rollRateDegPerSec}
          onRollRateChange={state.setRollRateDegPerSec}
          rollDirection={state.rollDirection}
          onRollDirectionChange={state.setRollDirection}
          speedMode={state.speedMode}
          onSpeedModeChange={state.setSpeedMode}
          onStep={state.requestStep}
          targetIndex={state.dynamicTargetIndex}
          onTargetIndexChange={state.setDynamicTargetIndex}
          targetMode={state.targetMode}
          onTargetModeChange={state.setTargetMode}
          running={state.dynamicRunning}
          onToggleRunning={state.toggleDynamicRunning}
          onReset={state.handleDynamicReset}
        />
      )}
    </div>
  )
}
