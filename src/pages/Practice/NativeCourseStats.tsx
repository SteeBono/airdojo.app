import type { NativeMapRuntimeStatus } from '@/physics/nativeMapRuntime'
import type { NativeCoursePhase } from './modes/useNativeCourseMode'

interface NativeCourseStatsProps {
  status: NativeMapRuntimeStatus
  phase: NativeCoursePhase
  fallCount: number
  showTimer: boolean
  showCheckpoints: boolean
  onReset: () => void

  orientationHint: string | null
}

export function NativeCourseStats({
  status,
  phase,
  fallCount,
  showTimer,
  showCheckpoints,
  onReset,
  orientationHint,
}: NativeCourseStatsProps) {
  const recoveryLocked = phase === 'falling' || phase === 'awaiting-action'

  return (
    <div className="flex flex-col gap-3">
      {status.completed && (
        <div className="rounded-md border border-emerald-400 bg-emerald-50 px-3 py-2 text-center text-sm font-semibold text-emerald-700">
          Course complete!
          {status.withinTime !== null && (status.withinTime ? ' (within time)' : ' (over time)')}
        </div>
      )}
      {orientationHint && (
        <div className="rounded-md border border-purple-400 bg-purple-50 px-3 py-2 text-center text-sm font-semibold text-purple-700">
          {orientationHint}
        </div>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-neutral-600">
        {showCheckpoints && (
          <>
            <dt>Checkpoints</dt>
            <dd>
              {status.checkpointsPassed} / {status.totalCheckpoints}
            </dd>
          </>
        )}
        <dt>Safe checkpoint</dt>
        <dd>{status.safeCheckpointOrder || 'Start'}</dd>
        <dt>Falls</dt>
        <dd>{fallCount}</dd>
        {showTimer && (
          <>
            <dt>Elapsed</dt>
            <dd>{status.elapsedSec.toFixed(1)} s</dd>
          </>
        )}
      </dl>
      <button
        type="button"
        onClick={onReset}
        disabled={recoveryLocked}
        className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700 disabled:opacity-50"
      >
        Restart course
      </button>
    </div>
  )
}
