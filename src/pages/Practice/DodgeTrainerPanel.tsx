import type { DifficultyLevel } from '@/engine/types'
import type { DodgeOutcome } from '@/physics/dodgeExercise'
import { DifficultySelector } from '@/pages/Training/DifficultySelector'
import { useControllerId } from '@/input/gamepadIdentity'
import { GamepadButtonIcon } from '@/components/GamepadButtonIcon'

interface DodgeTrainerPanelProps {
  difficulty: DifficultyLevel
  onDifficultyChange: (value: DifficultyLevel) => void
  outcome: DodgeOutcome | null
  sessionOutcomes: DodgeOutcome[]
  onNext: () => void
}

const OUTCOME_COPY: Record<DodgeOutcome['detail'], string> = {
  dodged: '',
  'plain-double-jump': 'Double jump instead of dodge. Push the stick further.',
  'landed-early': 'You landed before completing a dodge attempt.',
  timeout: "Time's up: no dodge was attempted.",
}

export function DodgeTrainerPanel({
  difficulty,
  onDifficultyChange,
  outcome,
  sessionOutcomes,
  onNext,
}: DodgeTrainerPanelProps) {
  const controllerId = useControllerId()
  const correctCount = sessionOutcomes.filter((o) => o.result.withinTolerance).length
  const accuracy =
    sessionOutcomes.length > 0 ? Math.round((correctCount / sessionOutcomes.length) * 100) : null

  return (
    <div className="flex flex-col gap-4">
      <DifficultySelector value={difficulty} onChange={onDifficultyChange} />

      {outcome ? (
        <div
          className={`rounded-md border p-3 text-sm ${
            outcome.result.withinTolerance
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-rose-300 bg-rose-50 text-rose-800'
          }`}
        >
          {outcome.detail === 'dodged' ? (
            <p>
              {outcome.result.withinTolerance ? 'On target: ' : 'Off target: '}
              {outcome.result.angularErrorDeg.toFixed(0)}° from the intended direction (reaction{' '}
              {outcome.result.reactionTimeMs.toFixed(0)}ms).
            </p>
          ) : (
            <p>{OUTCOME_COPY[outcome.detail]}</p>
          )}
          <button
            type="button"
            data-pad-primary
            onClick={onNext}
            className="group mt-2 inline-flex items-center gap-2 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-700"
          >
            Next
            {controllerId && (
              <GamepadButtonIcon
                controllerId={controllerId}
                button="south"
                className="!h-5 !w-5 !hidden group-focus:!inline-block"
              />
            )}
          </button>
        </div>
      ) : (
        <p className="text-sm text-neutral-500">Waiting for your attempt…</p>
      )}

      {accuracy != null && (
        <p className="text-xs text-neutral-500">
          This session: {correctCount}/{sessionOutcomes.length} on target ({accuracy}%)
        </p>
      )}
    </div>
  )
}
