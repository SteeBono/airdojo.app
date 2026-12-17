import { GamepadButtonIcon } from '@/ui/components/GamepadButtonIcon'
import type { ExerciseResult, StickInput } from '@/engine/types'
import { useControllerId } from '@/input/gamepadIdentity'

export type ExerciseOutcome = ExerciseResult | 'timeout'

interface FeedbackPanelProps {
  outcome: ExerciseOutcome
  expected: StickInput
  onNext: () => void
}

export function FeedbackPanel({ outcome, expected, onNext }: FeedbackPanelProps) {
  const controllerId = useControllerId()
  const timedOut = outcome === 'timeout'
  const correct = outcome !== 'timeout' && outcome.withinTolerance

  return (
    <div
      className={`rounded-lg border-2 p-4 ${
        timedOut
          ? 'border-dashed border-neutral-400'
          : correct
            ? 'border-solid border-emerald-600'
            : 'border-solid border-rose-600'
      }`}
    >
      <div className="flex items-center gap-2 text-sm font-semibold">
        <span aria-hidden="true">{timedOut ? '…' : correct ? '✓' : '✗'}</span>
        <span>{timedOut ? 'No input received' : correct ? 'Correct' : 'Incorrect'}</span>
      </div>

      {outcome !== 'timeout' && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-neutral-600">
          <dt>Angular error</dt>
          <dd>{outcome.angularErrorDeg.toFixed(1)}°</dd>
          <dt>Reaction time</dt>
          <dd>{Math.max(0, outcome.reactionTimeMs).toFixed(0)} ms</dd>
          <dt>Expected input</dt>
          <dd>
            x {expected.x.toFixed(2)}, y {expected.y.toFixed(2)}
          </dd>
          <dt>Your input</dt>
          <dd>
            x {outcome.firstInput.x.toFixed(2)}, y {outcome.firstInput.y.toFixed(2)}
          </dd>
        </dl>
      )}

      <button
        type="button"
        data-pad-primary
        onClick={onNext}
        className="group mt-4 w-full rounded-md border border-neutral-900 px-3 py-1.5 text-sm"
      >
        <span className="inline-flex items-center gap-2">
          Next exercise
          {controllerId && (
            <GamepadButtonIcon
              controllerId={controllerId}
              button="south"
              className="!h-5 !w-5 !hidden group-focus:!inline-block"
            />
          )}
        </span>
      </button>
    </div>
  )
}
