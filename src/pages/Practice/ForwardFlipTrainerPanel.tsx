import type { ForwardFlipKind, ForwardFlipOutcome } from '@/physics/forwardFlipExercise'
import type { ForwardFlipModeState } from './modes/useForwardFlipMode'
import { UU_TO_SCENE } from '@/physics/coordinates'

const RESULTS: Record<ForwardFlipOutcome['reason'], string> = {
  success: 'Flip complete!',
  'no-diagonal': 'No forward diagonal dodge detected.',
  'no-early-cancel': 'Cancel earlier with opposite pitch.',
  'no-boost': 'Keep boosting during the dodge.',
  'not-upright': 'Recover your orientation before landing.',
  'wrong-heading': 'Recover your original heading.',
  timeout: 'No stable landing within 3 seconds.',
}
export function ForwardFlipTrainerPanel({
  kind,
  state,
}: {
  kind: ForwardFlipKind
  state: ForwardFlipModeState
}) {
  const speed = kind === 'speed-flip'
  const { phase, outcome, attempts, successes, handleReset } = state
  const hint =
    phase === 'ready'
      ? speed
        ? 'Accelerate, boost and jump'
        : 'Jump'
      : phase === 'jump'
        ? 'Forward diagonal dodge (left or right)'
        : phase === 'dodge'
          ? speed
            ? 'Pull back immediately to cancel'
            : 'Release the stick and recover'
          : phase === 'cancel'
            ? 'Air roll if needed; keep boosting'
            : 'Land on your wheels'
  return (
    <div className="flex flex-col gap-3 text-sm">
      <h2 className="font-bold">{speed ? 'Speed Flip' : 'Diagonal Flip'} Trainer</h2>
      {!outcome && <p className="font-semibold text-blue-700">{hint}</p>}
      {outcome && (
        <div
          className={`rounded-lg border p-3 ${outcome.success ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-rose-300 bg-rose-50 text-rose-800'}`}
        >
          <p className="font-semibold">{RESULTS[outcome.reason]}</p>
          <p>Time: {(outcome.elapsedMs / 1000).toFixed(2)} s</p>
          <p>Dodge angle: {outcome.dodgeAngleDeg?.toFixed(1) ?? 'N/A'}°</p>
          {speed && (
            <p>
              Cancel input:{' '}
              {outcome.cancelMs === null ? 'N/A' : `${outcome.cancelMs.toFixed(0)} ms`}
            </p>
          )}
          <p>Heading error: {outcome.headingErrorDeg?.toFixed(1) ?? 'N/A'}°</p>
          <p>Peak horizontal speed: {(outcome.peakSpeedScene / UU_TO_SCENE).toFixed(0)} UU/s</p>
        </div>
      )}
      <p className="text-xs text-neutral-500">
        This session: {successes}/{attempts} successful
      </p>
      <button
        type="button"
        data-pad-primary
        onClick={handleReset}
        className="rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white"
      >
        Retry
      </button>
    </div>
  )
}
