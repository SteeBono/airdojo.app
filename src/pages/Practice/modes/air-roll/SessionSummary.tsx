import type { ExerciseResult } from '@/engine/types'

interface SessionSummaryProps {
  history: ExerciseResult[]
}

export function SessionSummary({ history }: SessionSummaryProps) {
  if (history.length === 0) {
    return <p className="text-sm text-neutral-500">No exercises completed yet this session.</p>
  }

  const correctCount = history.filter((r) => r.withinTolerance).length
  const avgAngularError = history.reduce((sum, r) => sum + r.angularErrorDeg, 0) / history.length
  const avgReactionMs = history.reduce((sum, r) => sum + r.reactionTimeMs, 0) / history.length

  return (
    <div className="rounded-lg p-4 text-sm">
      <h2 className="font-medium text-neutral-800">This session</h2>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-neutral-600">
        <dt>Accuracy</dt>
        <dd>
          {correctCount}/{history.length} ({((correctCount / history.length) * 100).toFixed(0)}%)
        </dd>
        <dt>Avg angular error</dt>
        <dd>{avgAngularError.toFixed(1)}°</dd>
        <dt>Avg reaction time</dt>
        <dd>{avgReactionMs.toFixed(0)} ms</dd>
      </dl>
    </div>
  )
}
