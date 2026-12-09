import type { Vector3Tuple } from '@/engine/types'
import { distanceTo } from '@/engine/vectorMath'

interface SpatialStatsProps {
  position: Vector3Tuple
  linearVelocity: Vector3Tuple
  target: Vector3Tuple
  reachedCount: number
  elapsedMs: number

  hasJumped: boolean
  hasDoubleJumped: boolean
  /** True while a dodge's flip rotation is actively playing out. */
  isFlipping: boolean
  /** Called once per Reset-button press (edge-triggered), so a held button doesn't reset repeatedly. */
  onReset: () => void

  showTimer?: boolean
}

function magnitude(v: Vector3Tuple): number {
  return Math.hypot(v[0], v[1], v[2])
}

export function SpatialStats({
  position,
  linearVelocity,
  target,
  reachedCount,
  elapsedMs,
  hasJumped,
  hasDoubleJumped,
  isFlipping,
  onReset,
  showTimer = true,
}: SpatialStatsProps) {
  const distance = distanceTo(position, target)
  const speed = magnitude(linearVelocity)
  const jumpsLeft = hasDoubleJumped ? 0 : hasJumped ? 1 : 2

  return (
    <div className="flex flex-col gap-3">
      {isFlipping && (
        <div className="rounded-md border border-violet-400 bg-violet-50 px-3 py-1.5 text-center text-sm font-medium text-violet-700">
          Dodging
        </div>
      )}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-neutral-600">
        <dt>Distance to target</dt>
        <dd>{distance.toFixed(1)} u</dd>
        <dt>Speed</dt>
        <dd>{speed.toFixed(1)} u/s</dd>
        <dt>Targets reached</dt>
        <dd>{reachedCount}</dd>
        <dt>Jumps</dt>
        <dd>{jumpsLeft} left</dd>
        {showTimer && (
          <>
            <dt>Elapsed</dt>
            <dd>{(elapsedMs / 1000).toFixed(1)} s</dd>
          </>
        )}
      </dl>
      <button
        type="button"
        onClick={onReset}
        className="rounded-md border border-neutral-300 px-3 py-2 text-sm"
      >
        Reset training
      </button>
    </div>
  )
}
