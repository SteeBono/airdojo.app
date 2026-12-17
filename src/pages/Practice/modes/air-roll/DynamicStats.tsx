import { useInputSource } from '@/input/useInputSource'
import { StickVisualizer } from '@/svg/StickVisualizer'
import { computeAngularErrorDeg } from '@/engine/validation'
import type { RecommendedInput } from '@/engine/targeting'
import type { Bindings } from '@/input/bindings'

interface DynamicStatsProps {
  bindings: Bindings
  deadzone: number
  recommended: RecommendedInput
  elapsedMs: number
  withinToleranceMs: number
}

function magnitude(input: { x: number; y: number }): number {
  return Math.hypot(input.x, input.y)
}

export function DynamicStats({
  bindings,
  deadzone,
  recommended,
  elapsedMs,
  withinToleranceMs,
}: DynamicStatsProps) {
  const snapshot = useInputSource(bindings, deadzone)
  const angularErrorDeg =
    magnitude(snapshot.stick) >= deadzone && !recommended.degenerate
      ? computeAngularErrorDeg(snapshot.stick, recommended)
      : null
  const onTargetPct = elapsedMs > 0 ? Math.round((withinToleranceMs / elapsedMs) * 100) : 0

  return (
    <div className="flex flex-col items-center gap-3">
      <StickVisualizer
        x={snapshot.stick.x}
        y={snapshot.stick.y}
        ghost={recommended.degenerate ? null : recommended}
        deadzone={deadzone}
        label="Live stick input"
      />
      <p className="text-sm text-neutral-600">
        {angularErrorDeg == null
          ? 'Awaiting input…'
          : `Angular error: ${angularErrorDeg.toFixed(1)}°`}
      </p>
      <dl className="grid w-full grid-cols-2 gap-x-4 gap-y-1 text-sm text-neutral-600">
        <dt>Elapsed</dt>
        <dd>{(elapsedMs / 1000).toFixed(1)} s</dd>
        <dt>On target</dt>
        <dd>{onTargetPct}%</dd>
      </dl>
    </div>
  )
}
