import { GameButton } from '@/ui/components/GameButton'
import { GameScreen } from '@/ui/shell/GameScreen'
import { CURATED_COURSES } from '@/maps/courses/registry'
import { readCourseRecord } from '@/persistence/courseRecords'
import { Link } from 'react-router-dom'
import { coursePracticeUrl } from '@/ui/navigation/practiceLinks'
import { ConfirmActionDialog } from '@/ui/components/ConfirmActionDialog'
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
  const [loadError, setLoadError] = useState(false)

  useEffect(() => {
    void getAllAttempts()
      .then((loadedAttempts) => {
        setAttempts(loadedAttempts)
        setLoaded(true)
      })
      .catch(() => {
        setLoadError(true)
        setLoaded(true)
      })
  }, [])

  const handleClear = () => {
    setConfirmClear(false)
    void clearAttempts()
      .then(() => setAttempts([]))
      .catch(() => setLoadError(true))
  }

  const overall = computeOverallStats(attempts)
  const byRoll = withAllBuckets(computeByRollBucket(attempts))
  const byTarget = computeByTargetLabel(attempts)
  const sessions = computeSessionHistory(attempts)

  return (
    <GameScreen
      title="Progress"
      eyebrow="Main menu / Training profile"
      description="Your local training history and personal bests. No account required."
    >
      <div className="game-progress game-dark-controls" data-menu-spatial>
        <div className="game-progress-heading">
          <h2 className="game-result-title">Mechanics statistics</h2>
          {attempts.length > 0 && (
            <GameButton variant="danger" onClick={() => setConfirmClear(true)}>
              Clear history
            </GameButton>
          )}
        </div>

        {loadError && (
          <p role="alert" className="game-option-copy">
            Training history could not be accessed or cleared. Try again later.
          </p>
        )}
        {!loaded ? (
          <p role="status">Loading training history…</p>
        ) : attempts.length === 0 ? (
          <p className="mt-10 text-sm text-neutral-500">
            No graded attempts recorded yet; complete some graded exercises to see stats here.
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
                <div key={label} className="game-progress-card">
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

            <section className="game-progress-section">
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
              <section className="game-progress-section">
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
              <section className="game-progress-section">
                <h2 className="text-sm font-medium text-neutral-700">Session history</h2>
                <div className="game-history-list">
                  {sessions.map((session) => (
                    <div key={session.sessionId} className="game-history-row">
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
        <section className="game-progress-section">
          <h2 className="game-result-title">Rings personal bests</h2>
          <p className="game-option-copy">
            Best local runs for the current version of each curated course. Practice settings may
            differ between runs.
          </p>
          <div className="game-record-list">
            {CURATED_COURSES.map(({ map, difficulty }) => {
              const record = readCourseRecord(map)
              return (
                <div key={map.metadata.id} className="game-history-row game-record-row">
                  <div>
                    <strong>{map.metadata.name}</strong>
                    <small>{difficulty}</small>
                  </div>
                  <span>{record ? `${record.elapsedSec.toFixed(2)} s` : 'Not set'}</span>
                  <span>{record ? `${record.fallCount} falls` : '—'}</span>
                  <Link
                    className="game-button game-button--secondary"
                    to={coursePracticeUrl(map.metadata.id)}
                  >
                    Play
                  </Link>
                </div>
              )
            })}
          </div>
        </section>
      </div>
      {confirmClear && (
        <ConfirmActionDialog
          title="Clear history?"
          description="Delete graded attempt history. Rings personal bests are kept. This cannot be undone."
          confirmLabel="Clear history"
          onCancel={() => setConfirmClear(false)}
          onConfirm={handleClear}
        />
      )}
    </GameScreen>
  )
}
