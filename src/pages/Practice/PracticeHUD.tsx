import { controllerOptions, useControllerId } from '@/input/gamepadIdentity'

interface PracticeHUDProps {
  modeLabel: string
  courseLabel?: string
  elapsedSec?: number
  checkpointsPassed?: number
  totalCheckpoints?: number
  fallCount?: number
  boost?: number
  orientationHint?: string | null
  simulationSpeed?: number
  statusMessage?: string
  onOptions: () => void
}

function formatPracticeTime(elapsedSec: number) {
  const tenths = Math.max(0, Math.round(elapsedSec * 10))
  return `${String(Math.floor(tenths / 600)).padStart(2, '0')}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`
}

export function PracticeHUD({
  modeLabel,
  courseLabel,
  elapsedSec,
  checkpointsPassed,
  totalCheckpoints,
  fallCount,
  boost,
  orientationHint,
  simulationSpeed = 1,
  statusMessage,
  onOptions,
}: PracticeHUDProps) {
  const id = useControllerId()
  const boostPercent = Math.min(100, Math.max(0, boost ?? 0))
  return (
    <div className="game-hud pointer-events-none absolute inset-0">
      <div className="game-hud-mode">
        <p className="game-eyebrow">{modeLabel}</p>
        {courseLabel && <strong>{courseLabel}</strong>}
        {fallCount !== undefined && <small>Falls · {fallCount}</small>}
      </div>
      {(elapsedSec !== undefined || checkpointsPassed !== undefined) && (
        <div className="game-hud-timing">
          {elapsedSec !== undefined && <strong>{formatPracticeTime(elapsedSec)}</strong>}
          {checkpointsPassed !== undefined && (
            <>
              <span>
                {checkpointsPassed} / {totalCheckpoints} rings
              </span>
              <div className="game-hud-progress" aria-hidden="true">
                <i
                  style={{
                    width: `${Math.min(100, Math.max(0, (checkpointsPassed / Math.max(1, totalCheckpoints ?? 1)) * 100))}%`,
                  }}
                />
              </div>
            </>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={onOptions}
        className="game-hud-pause pointer-events-auto"
        data-menu-sound-scope
      >
        {id ? controllerOptions(id) : 'Esc'} · Pause
      </button>
      {boost !== undefined && (
        <div className="game-hud-boost" aria-label={`Boost ${Math.round(boostPercent)} percent`}>
          <svg viewBox="0 0 112 112" aria-hidden="true">
            <circle cx="56" cy="56" r="48" fill="#08111de0" stroke="#35465c" strokeWidth="5" />
            <circle
              cx="56"
              cy="56"
              r="48"
              pathLength="100"
              fill="none"
              stroke="#fb923c"
              strokeWidth="5"
              strokeDasharray={`${boostPercent} 100`}
              transform="rotate(-90 56 56)"
            />
          </svg>
          <div>
            <strong>{Math.round(boostPercent)}</strong>
            <span>BOOST</span>
          </div>
        </div>
      )}
      {simulationSpeed !== 1 && (
        <div className="game-hud-speed">{Math.round(simulationSpeed * 100)}% SPEED</div>
      )}
      {(orientationHint || statusMessage) && (
        <div
          role="status"
          className={`game-hud-status ${orientationHint ? 'game-hud-warning' : ''}`}
        >
          {orientationHint || statusMessage}
        </div>
      )}
    </div>
  )
}
