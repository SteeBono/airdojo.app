import type { AccuracyStats } from '@/analytics/aggregates'

interface StatBarProps {
  label: string
  stats: AccuracyStats
}

/**
 * One labeled accuracy bar. Never relies on the bar's fill alone (README
 * §17: "avoid misleading conclusions when the amount of collected data is
 * insufficient"); the percentage and sample count are always printed as
 * text, and a 0-sample bucket says so explicitly instead of rendering an
 * empty/misleading 0% bar.
 */
export function StatBar({ label, stats }: StatBarProps) {
  return (
    <div className="flex items-center gap-3 py-1">
      <span className="w-16 shrink-0 text-sm text-neutral-600">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-neutral-200">
        {stats.count > 0 && (
          <div
            className="h-full rounded-full bg-neutral-900"
            style={{ width: `${Math.round(stats.accuracy * 100)}%` }}
          />
        )}
      </div>
      <span className="w-32 shrink-0 text-right text-sm text-neutral-600">
        {stats.count === 0
          ? 'no data'
          : stats.hasEnoughData
            ? `${Math.round(stats.accuracy * 100)}% (n=${stats.count})`
            : `~${Math.round(stats.accuracy * 100)}% (n=${stats.count}, low)`}
      </span>
    </div>
  )
}
