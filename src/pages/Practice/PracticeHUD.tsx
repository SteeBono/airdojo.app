import { controllerOptions, useControllerId } from '@/input/gamepadIdentity'
interface PracticeHUDProps {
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

export function PracticeHUD({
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
  const tenths = Math.max(0, Math.round((elapsedSec ?? 0) * 10))
  const minutes = Math.floor(tenths / 600)
  const formattedTime = `${String(minutes).padStart(2, '0')}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`

  const hudClass = 'rounded-xl border border-white/10 bg-black/50 ' + 'px-4 py-2 text-white-sm'

  return (
    <div className="pointer-events-none absolute inset-0">
      {checkpointsPassed !== undefined && (
        <div className={`absolute left-4 top-4 ${hudClass}`}>
          <div className="text-xs uppercase text-white/60">Rings</div>
          <div className="text-lg font-bold tabular-nums">
            {checkpointsPassed} / {totalCheckpoints}
          </div>
        </div>
      )}

      {elapsedSec !== undefined && (
        <div className={`absolute left-1/2 top-4 -translate-x-1/2 ${hudClass}`}>
          <div className="text-center text-xs uppercase text-white/60">Time</div>
          <div className="text-2xl font-bold tabular-nums text-white">{formattedTime}</div>
        </div>
      )}

      <button
        type="button"
        onClick={onOptions}
        className={`pointer-events-auto text-white absolute right-4 top-4 ${hudClass}`}
      >
        ☰ {id ? controllerOptions(id) : 'Options'}
      </button>

      {fallCount !== undefined && (
        <div className={`absolute bottom-4 left-4 text-white ${hudClass}`}>Falls: {fallCount}</div>
      )}

      {boost !== undefined && (
        <div className="absolute bottom-6 right-6 flex h-20 w-20 items-center justify-center rounded-full border-4 border-amber-400 bg-black/60 text-2xl font-bold text-white tabular-nums">
          {Math.round(boost)}
        </div>
      )}

      {simulationSpeed !== 1 && (
        <div className={`absolute text-white bottom-4 left-1/2 -translate-x-1/2 ${hudClass}`}>
          {Math.round(simulationSpeed * 100)}% speed
        </div>
      )}
      {statusMessage && !orientationHint && (
        <div
          role="status"
          className={`absolute text-white bottom-24 left-1/2 -translate-x-1/2 ${hudClass}`}
        >
          {statusMessage}
        </div>
      )}
      {orientationHint && (
        <div className="absolute text-white bottom-24 left-1/2 -translate-x-1/2 rounded-lg bg-red-600/90 px-4 py-2 text-sm font-medium text-white">
          {orientationHint}
        </div>
      )}
    </div>
  )
}
