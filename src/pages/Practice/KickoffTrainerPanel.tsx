import { KICKOFF_REFERENCE_SEC, KICKOFF_START_BOOST } from '@/physics/kickoffExercise'
import { KICKOFF_SPAWNS, getKickoffSpawn } from '@/physics/kickoffSpawns'
import type { KickoffModeState } from './modes/useKickoffMode'
export function KickoffTrainerPanel({ state }: { state: KickoffModeState }) {
  const {
    outcome,
    elapsedSec,
    technique,
    bests,
    attempts,
    spawnId,
    handleSpawnChange,
    boostPadStatus,
    handleReset,
    handleTechniqueChange,
  } = state
  const speedBest = bests['speed-flip']
  const frontBest = bests['front-flip']
  const gain = speedBest === null || frontBest === null ? null : frontBest - speedBest
  const spawn = getKickoffSpawn(spawnId)
  const [lower, upper] = KICKOFF_REFERENCE_SEC
  return (
    <div className="flex min-h-0 max-h-[calc(100dvh-180px)] flex-col gap-3 text-sm">
      <h2 className="font-bold">Fast Kickoff</h2>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <p className="text-xs text-neutral-500">
          {spawn.label} · {Math.round(Math.hypot(spawn.x, spawn.y))} UU ·{' '}
          {Math.round(KICKOFF_START_BOOST)} boost · 34 boost pads
        </p>
        {boostPadStatus === 'unsupported' && (
          <p role="alert" className="text-xs font-semibold text-amber-600">
            Boost pads require a rebuilt RocketSim WASM. Run scripts/physics/build-wasm.sh.
          </p>
        )}
        {boostPadStatus === 'loading' && (
          <p className="text-xs text-neutral-500">Loading physics…</p>
        )}
        <div className="grid grid-cols-2 gap-1" role="group" aria-label="Spawn position">
          {KICKOFF_SPAWNS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={spawnId === item.id}
              onClick={() => handleSpawnChange(item.id)}
              className={`rounded-md px-2 py-2 text-xs font-semibold ${spawnId === item.id ? 'bg-blue-600 text-white' : 'bg-neutral-100 text-neutral-700'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          {(['speed-flip', 'front-flip'] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={technique === id}
              onClick={() => handleTechniqueChange(id)}
              className={`flex-1 rounded-md px-2 py-2 text-xs font-semibold ${technique === id ? 'bg-blue-600 text-white' : 'bg-neutral-100 text-neutral-700'}`}
            >
              {id === 'speed-flip' ? 'Speed Flip' : 'Front Flip'}
            </button>
          ))}
        </div>
        <p className="text-xs text-neutral-500">
          Label the technique you are practising; inputs are not restricted.
        </p>
        <div className="text-3xl font-bold tabular-nums">{elapsedSec.toFixed(2)} s</div>
        {!outcome && boostPadStatus === 'ready' && (
          <p>
            {elapsedSec === 0
              ? 'Accelerate or boost to start. Hit the ball as fast as possible.'
              : 'Reach the ball!'}
          </p>
        )}
        {outcome && (
          <div className="rounded-lg border border-neutral-200 p-3">
            <p className="font-semibold">
              {outcome.reason === 'timeout'
                ? 'Time limit reached'
                : 'Ball touch detected (estimated)'}
            </p>
            {outcome.reason !== 'timeout' && (
              <>
                <p>Car speed: {outcome.contactSpeedUU.toFixed(0)} UU/s</p>
                <p>Ball speed: {outcome.ballSpeedUU.toFixed(0)} UU/s</p>
                <p>Boost remaining: {outcome.boostRemaining.toFixed(0)}</p>
              </>
            )}
          </div>
        )}
        <div className="rounded-lg border border-neutral-200 p-3 tabular-nums">
          <p>Speed flip best: {speedBest === null ? 'N/A' : `${speedBest.toFixed(3)} s`}</p>
          <p>Front flip best: {frontBest === null ? 'N/A' : `${frontBest.toFixed(3)} s`}</p>
          {gain !== null && (
            <p className={`font-semibold ${gain > 0 ? 'text-emerald-700' : 'text-neutral-700'}`}>
              Speed flip gain: {gain >= 0 ? '+' : ''}
              {gain.toFixed(3)} s
            </p>
          )}
          <p className="text-xs text-neutral-500">
            {attempts} attempts this session · records per spawn
          </p>
        </div>
        <p className="text-xs text-neutral-500">
          Community reference: {lower.toFixed(2)}–{upper.toFixed(2)} s (different training setup;
          not a pass/fail threshold). Timing is in simulation seconds; contact is inferred.
        </p>
      </div>
      <button
        type="button"
        data-pad-primary
        disabled={boostPadStatus !== 'ready'}
        onClick={handleReset}
        className="shrink-0  rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white"
      >
        Retry
      </button>
    </div>
  )
}
