import { Link } from 'react-router-dom'
import { GameButton } from '@/ui/components/GameButton'
import type { NativeMapRuntimeStatus } from '@/physics/nativeMapRuntime'

interface CourseResultProps {
  name: string
  status: NativeMapRuntimeStatus
  fallCount: number
  onRestart: () => void
}

/** Presentation only: the course runtime still owns timing, completion and reset. */
export function CourseResult({ name, status, fallCount, onRestart }: CourseResultProps) {
  return (
    <div className="game-result-backdrop">
      <section
        data-pad-result
        className="game-result-panel game-dark-controls"
        aria-label="Course results"
      >
        <p className="game-eyebrow">Rings / Session results</p>
        <h2 className="game-result-title">Course complete!</h2>
        <p className="game-option-copy">{name}</p>
        <dl className="game-result-metrics">
          <div>
            <dt>Time</dt>
            <dd>{status.elapsedSec.toFixed(2)} s</dd>
          </div>
          <div>
            <dt>Checkpoints</dt>
            <dd>
              {status.checkpointsPassed} / {status.totalCheckpoints}
            </dd>
          </div>
          <div>
            <dt>Falls</dt>
            <dd>{fallCount}</dd>
          </div>
        </dl>
        {status.withinTime !== null && (
          <p className="game-result-status" data-success={status.withinTime}>
            {status.withinTime ? 'Within time' : 'Over time'}
          </p>
        )}
        <div className="game-result-actions">
          <GameButton variant="primary" data-pad-primary onClick={onRestart}>
            Restart course
          </GameButton>
          <Link className="game-button game-button--secondary" to="/play/rings">
            Change course
          </Link>
          <Link className="game-button game-button--secondary" to="/">
            Main menu
          </Link>
        </div>
      </section>
    </div>
  )
}
