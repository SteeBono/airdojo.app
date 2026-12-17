import { GameButton } from '@/ui/components/GameButton'
import type { HalfFlipModeState } from './useHalfFlipMode'
import type { HalfFlipOutcome } from '@/physics/halfFlipExercise'

const STEPS = [
  ['ready', 'Reverse, then jump'],
  ['jump', 'Pull the stick back and jump again'],
  ['backflip', 'Push the stick forward to cancel'],
  ['cancel', 'Hold air roll to recover'],
  ['recovery', 'Land facing the opposite direction'],
] as const
const RESULTS: Record<HalfFlipOutcome['reason'], string> = {
  success: 'Half flip complete!',
  'no-backflip': 'No backward dodge detected.',
  'no-cancel': 'No opposite pitch input during the dodge.',
  'wrong-heading': 'Land facing the opposite direction.',
  'not-upright': 'Recover your orientation before landing.',
  timeout: 'No stable landing within 3 seconds.',
}

export function HalfFlipTrainerPanel({ state }: { state: HalfFlipModeState }) {
  const { phase, outcome, attempts, successes, handleReset } = state
  const current = STEPS.findIndex(([id]) => id === phase)
  return (
    <div className="flex flex-col gap-3 text-sm">
      <h2 className="font-bold">Half Flip Trainer</h2>
      <div className="flex flex-col gap-1.5">
        {STEPS.map(([id, label], index) => (
          <div
            key={id}
            className={index === current ? 'font-semibold text-blue-700' : 'text-neutral-500'}
          >
            {index + 1}. {label}
          </div>
        ))}
      </div>
      {outcome && (
        <div className="game-attempt-result" data-success={outcome.success}>
          <p className="font-semibold">{RESULTS[outcome.reason]}</p>
          <p>Time: {(outcome.elapsedMs / 1000).toFixed(2)} s</p>
          <p>
            Cancel input: {outcome.cancelMs === null ? 'N/A' : `${outcome.cancelMs.toFixed(0)} ms`}
          </p>
          <p>
            Heading error:{' '}
            {outcome.headingErrorDeg === null ? 'N/A' : `${outcome.headingErrorDeg.toFixed(0)}°`}
          </p>
          <p>Upright error: {outcome.uprightErrorDeg.toFixed(0)}°</p>
        </div>
      )}
      <p className="text-xs text-neutral-500">
        This session: {successes}/{attempts} successful
      </p>
      <GameButton variant="primary" data-pad-primary onClick={handleReset}>
        Retry
      </GameButton>
    </div>
  )
}
