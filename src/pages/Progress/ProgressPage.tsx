import { ConfirmActionDialog } from '@/components/ConfirmActionDialog'
import { useEffect, useState } from 'react'
import { getAllAttempts, clearAttempts } from '@/persistence/repository'
import type { StoredAttempt } from '@/persistence/db'
import {
  computeOverallStats,
  computeByRollBucket,
  computeByTargetLabel,
  computeSessionHistory,
  type RollBucketStats,
} from '@/analytics/aggregates'
import { ROLL_BUCKET_DEG } from '@/analytics/classify'
import { StatBar } from './StatBar'

const ALL_ROLL_BUCKETS_DEG = Array.from(
  { length: 360 / ROLL_BUCKET_DEG },
  (_, i) => i * ROLL_BUCKET_DEG,
)

function withAllBuckets(stats: RollBucketStats[]): RollBucketStats[] {
  const byBucket = new Map(stats.map((s) => [s.rollBucketDeg, s]))
  return ALL_ROLL_BUCKETS_DEG.map(
    (rollBucketDeg) =>
      byBucket.get(rollBucketDeg) ?? {
        rollBucketDeg,
        count: 0,
        accuracy: 0,
        avgAngularErrorDeg: 0,
        avgReactionTimeMs: 0,
        hasEnoughData: false,
      },
  )
}

function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString()
}

export function ProgressPage() {
  const [attempts, setAttempts] = useState<StoredAttempt[]>([])
  const [loaded, setLoaded] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  useEffect(() => {
    void getAllAttempts().then((loadedAttempts) => {
      setAttempts(loadedAttempts)
      setLoaded(true)
    })
  }, [])

  const handleClear = () => {
    setConfirmClear(false)
    void clearAttempts().then(() => setAttempts([]))
  }

  const overall = computeOverallStats(attempts)
  const byRoll = withAllBuckets(computeByRollBucket(attempts))
  const byTarget = computeByTargetLabel(attempts)
  const sessions = computeSessionHistory(attempts)

  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center p-6 pt-24 pb-14">
      <div
        data-pad-scroll
        className="w-full max-w-3xl max-h-full overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Progress</h1>
            <p className="mt-1 text-sm text-neutral-600">
              Accuracy, reaction time, and weakness breakdowns from locally stored training history
              (no server, no account: stored in this browser only).
            </p>
          </div>
          {attempts.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="shrink-0 rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700"
            >
              Clear history
            </button>
          )}
        </div>

        {loaded && attempts.length === 0 ? (
          <p className="mt-10 text-sm text-neutral-500">
            No graded attempts recorded yet; complete some exercises in Training to see stats here.
          </p>
        ) : (
          <>
            <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {(
                [
                  ['Overall', overall.all],
                  ['Unassisted', overall.unassisted],
                  ['Assisted', overall.assisted],
                ] as const
              ).map(([label, stats]) => (
                <div key={label} className="rounded-lg border border-neutral-200 p-4">
                  <h2 className="text-sm font-medium text-neutral-700">{label}</h2>
                  {stats.count === 0 ? (
                    <p className="mt-2 text-sm text-neutral-500">no data</p>
                  ) : (
                    <dl className="mt-2 space-y-1 text-sm text-neutral-600">
                      <div className="flex justify-between">
                        <dt>Accuracy</dt>
                        <dd>
                          {Math.round(stats.accuracy * 100)}%{' '}
                          {!stats.hasEnoughData && (
                            <span className="text-neutral-400">(low n)</span>
                          )}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>Avg angular error</dt>
                        <dd>{stats.avgAngularErrorDeg.toFixed(1)}°</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>Avg reaction time</dt>
                        <dd>{stats.avgReactionTimeMs.toFixed(0)} ms</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>Attempts</dt>
                        <dd>{stats.count}</dd>
                      </div>
                    </dl>
                  )}
                </div>
              ))}
            </section>

            <section className="mt-10">
              <h2 className="text-sm font-medium text-neutral-700">Accuracy by roll angle</h2>
              <div className="mt-3">
                {byRoll.map((stats) => (
                  <StatBar
                    key={stats.rollBucketDeg}
                    label={`${stats.rollBucketDeg}°`}
                    stats={stats}
                  />
                ))}
              </div>
            </section>

            {byTarget.length > 0 && (
              <section className="mt-10">
                <h2 className="text-sm font-medium text-neutral-700">
                  Accuracy by target direction
                </h2>
                <div className="mt-3">
                  {byTarget.map((stats) => (
                    <StatBar key={stats.targetLabel} label={stats.targetLabel} stats={stats} />
                  ))}
                </div>
              </section>
            )}

            {sessions.length > 0 && (
              <section className="mt-10">
                <h2 className="text-sm font-medium text-neutral-700">Session history</h2>
                <div className="mt-3 divide-y divide-neutral-200 text-sm">
                  {sessions.map((session) => (
                    <div key={session.sessionId} className="flex items-center justify-between py-2">
                      <span className="text-neutral-600">
                        {formatTimestamp(session.startedAtMs)}
                      </span>
                      <span className="text-neutral-600">{session.count} exercises</span>
                      <span className="text-neutral-900">
                        {Math.round(session.accuracy * 100)}% accuracy
                      </span>
                      <span className="text-neutral-600">
                        {session.avgReactionTimeMs.toFixed(0)} ms avg
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
      {confirmClear && (
        <ConfirmActionDialog
          title="Clear history?"
          description="Delete all locally stored training history. This cannot be undone."
          confirmLabel="Clear history"
          onCancel={() => setConfirmClear(false)}
          onConfirm={handleClear}
        />
      )}
    </div>
  )
}
