import { ArenaScene } from './modes/ArenaMode'
import type { FreePlayBallAction } from '@/physics/freePlayBall'
import { STANDARD_BUTTON_LABELS } from '@/input/bindings'
import { MenuStepper } from '@/components/MenuStepper'
import { SimulationSpeedControl } from '@/components/SimulationSpeedControl'
import { useGameplayReset } from '@/input/useGameplayReset'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useSettingsStore } from '@/state/settingsStore'
import { FallRecoveryModal } from './FallRecoveryModal'
import { Scene } from '@/three/Scene'
import { SpatialStats } from './SpatialStats'
import { DodgeTrainerPanel } from './DodgeTrainerPanel'
import { NativeCourseStats } from './NativeCourseStats'
import { ProceduralCourseControls } from './ProceduralCourseControls'
import { CuratedCourseControls } from './CuratedCourseControls'
import type { Group } from 'three'
import { usePauseMenu } from '@/input/usePauseMenu'
import { PracticeHUD } from './PracticeHUD'
import { PracticeModeSelector } from './PracticeModeSelector'
import { isFlipMode, type PracticeMode, type FlipMode } from './practiceModes'
import { PerformanceMonitor, type PerformanceStats } from '@/three/PerformanceMonitor'
import { PerformanceHUD } from '@/components/PerformanceHUD'
import { SpatialMovementScene } from './modes/SpatialMovementMode'
import { useSpatialMovementMode } from './modes/useSpatialMovementMode'
import { DodgeDirectionScene } from './modes/DodgeDirectionMode'
import { useDodgeDirectionMode } from './modes/useDodgeDirectionMode'
import { FlipScene } from './modes/FlipMode'
import { useHalfFlipMode } from './modes/useHalfFlipMode'
import { HalfFlipTrainerPanel } from './HalfFlipTrainerPanel'
import { useForwardFlipMode } from './modes/useForwardFlipMode'
import { ForwardFlipTrainerPanel } from './ForwardFlipTrainerPanel'
import { useKickoffMode } from './modes/useKickoffMode'
import { KickoffScene } from './modes/KickoffMode'
import { KickoffTrainerPanel } from './KickoffTrainerPanel'
import { AirRollTrainingScene } from './modes/AirRollTrainingMode'
import { useAirRollTrainingMode } from './modes/useAirRollTrainingMode'
import { AirRollTrainingOverlay } from './AirRollTrainingOverlay'
import { AirRollTrainerPanel } from './AirRollTrainerPanel'
import { NativeCourseScene } from './modes/NativeCourseMode'
import { useNativeCourseMode } from './modes/useNativeCourseMode'
import { GamepadButtonIcon } from '@/components/GamepadButtonIcon'
import { useControllerId } from '@/input/gamepadIdentity'

const MODE_TO_PARAM: Record<PracticeMode, string> = {
  spatial: 'spatial',
  dodge: 'dodge',
  'half-flip': 'flip',
  'speed-flip': 'flip',
  'diagonal-flip': 'flip',
  kickoff: 'kickoff',
  arena: 'arena',
  'air-roll': 'air-roll',
  'native-course': 'rings',
}
const PARAM_TO_MODE: Record<string, PracticeMode> = {
  spatial: 'spatial',
  dodge: 'dodge',
  'half-flip': 'half-flip',
  'speed-flip': 'speed-flip',
  'diagonal-flip': 'diagonal-flip',
  kickoff: 'kickoff',
  arena: 'arena',
  'air-roll': 'air-roll',
  rings: 'native-course',
}

function readMode(params: URLSearchParams): PracticeMode {
  if (params.get('mode') === 'flip') {
    const exercise = params.get('exercise')
    return exercise === 'speed-flip' || exercise === 'diagonal-flip' ? exercise : 'half-flip'
  }
  return PARAM_TO_MODE[params.get('mode') ?? ''] ?? 'spatial'
}
const FLIP_EXERCISES: readonly { id: FlipMode; label: string }[] = [
  { id: 'half-flip', label: 'Half Flip' },
  { id: 'speed-flip', label: 'Speed Flip' },
  { id: 'diagonal-flip', label: 'Diagonal Flip' },
]

/** Exhaust offsets in scene units, relative to the centered visual model.
 * Forward is local -Z, so the exhaust sits at positive local Z.
 * The procedural body is 2.6 units long; glTF offsets are initial estimates
 * to be tuned against each model's actual rear bumper in the browser. */
const BOOST_NOZZLE_OFFSETS = {
  procedural: [0, 0, 1.35],
  brixen: [0, 0, 1.35],
  ryvex: [0, 0, 1.35],
} as const

const OVERLAY_CARD =
  'pointer-events-auto rounded-2xl border border-neutral-200 bg-white/90 shadow-lg shadow-neutral-900/5'

export function PracticePage() {
  const controllerId = useControllerId()
  const bindings = useSettingsStore((s) => s.bindings)
  const deadzone = useSettingsStore((s) => s.deadzone)
  const vehicleModel = useSettingsStore((s) => s.vehicleModel)
  const environmentQuality = useSettingsStore((s) => s.environmentQuality)
  const controlSettings = useSettingsStore((s) => s.controlSettings)
  const cameraSettings = useSettingsStore((s) => s.cameraSettings)
  const practiceSettings = useSettingsStore((s) => s.practiceSettings)
  const physicsInterpolation = useSettingsStore((s) => s.physicsInterpolation)

  const vehicleRef = useRef<Group>(null)

  const [searchParams, setSearchParams] = useSearchParams()
  const [mode, setModeState] = useState<PracticeMode>(() => readMode(searchParams))

  const spatial = useSpatialMovementMode()

  const dodge = useDodgeDirectionMode()
  const halfFlip = useHalfFlipMode()
  const speedFlip = useForwardFlipMode('speed-flip')
  const diagonalFlip = useForwardFlipMode('diagonal-flip')
  const kickoff = useKickoffMode()
  const setPracticeSetting = useSettingsStore((s) => s.setPracticeSetting)
  const [arenaResetKey, setArenaResetKey] = useState(0)
  const [arenaBoost, setArenaBoost] = useState(100)
  const [ballCamera, setBallCamera] = useState(false)
  const ballActionRef = useRef<FreePlayBallAction | null>(null)
  const [arenaBallMessage, setArenaBallMessage] = useState('')
  const resetArena = useCallback(() => {
    ballActionRef.current = null
    setArenaBallMessage('')
    setArenaResetKey((v) => v + 1)
    setArenaBoost(100)
  }, [])
  const activeFlip =
    mode === 'speed-flip' ? speedFlip : mode === 'diagonal-flip' ? diagonalFlip : halfFlip
  const renderFlipPanel = () =>
    mode === 'speed-flip' || mode === 'diagonal-flip' ? (
      <ForwardFlipTrainerPanel
        kind={mode}
        state={mode === 'speed-flip' ? speedFlip : diagonalFlip}
      />
    ) : (
      <HalfFlipTrainerPanel state={halfFlip} />
    )

  const airRoll = useAirRollTrainingMode()

  const [performanceStats, setPerformanceStats] = useState<PerformanceStats | null>(null)

  const nativeCourse = useNativeCourseMode()

  const recoveryActive = mode === 'native-course' && nativeCourse.frame.phase === 'awaiting-action'

  const pauseMenu = usePauseMenu(!recoveryActive)

  const isPaused = pauseMenu.isOpen
  const showOptions = isPaused && !recoveryActive
  // A course switch (`switchNativeCourse`) changes `WorldConfig.nativeMap`, which recreates the arena
  // (`usePhysicsWorld`) and re-registers the car on the new generation; the async engine/geometry load
  // this triggers keeps `phase` at 'loading' until the new arena + car are ready. Resuming before then
  // used to be possible unconditionally: `PhysicsVehicleController`'s own stale-handle guard handles it
  // safely (no crash), but gameplay would start the instant the engine resolved, mid-frame, rather than
  // only once the player has actually chosen to resume into a ready course. Gating here keeps the
  // engine-load gap entirely within the paused state, where it was already invisible, instead of
  // letting it potentially spill into the first moments of active play if the player clicks "Load
  // course" then "Resume" in quick succession.
  const courseStillLoading = mode === 'native-course' && nativeCourse.frame.phase === 'loading'

  // Shared by both directions of the URL<->mode sync: an in-app selector click
  // calls this then pushes the URL; a URL change (typed, linked, or
  // back/forward) calls this via the effect below. Either way the same
  // per-mode entry reset fires exactly once, guarded by the `next === mode`
  // no-op check below.
  const applyMode = useCallback(
    (next: PracticeMode) => {
      if (next === mode) return
      if (next === 'spatial') spatial.handleReset()
      else if (next === 'dodge') dodge.handleNext()
      else if (next === 'half-flip') halfFlip.handleReset()
      else if (next === 'speed-flip') speedFlip.handleReset()
      else if (next === 'diagonal-flip') diagonalFlip.handleReset()
      else if (next === 'kickoff') kickoff.handleReset()
      else if (next === 'arena') resetArena()
      else if (next === 'native-course') nativeCourse.handleEnter()
      // Air Roll Training has no physics arena to reset on entry: its static
      // sub-mode simply continues with whatever exercise index it was on.
      setModeState(next)
    },
    [mode, spatial, dodge, nativeCourse, halfFlip, speedFlip, diagonalFlip, kickoff, resetArena],
  )

  const handleModeChange = (next: PracticeMode) => {
    applyMode(next)
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        params.set('mode', MODE_TO_PARAM[next])
        if (isFlipMode(next)) params.set('exercise', next)
        else params.delete('exercise')
        return params
      },
      { replace: true },
    )
  }

  // Browser back/forward (or a direct link into `/practice?mode=...` while
  // already mounted) updates `searchParams` out from under the in-app
  // selector; resync `mode` state from it. `applyMode`'s own `next === mode`
  // guard makes this a no-op when the URL change originated from
  // `handleModeChange` itself (mode state is already set by the time this
  // effect's dependency fires).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resyncing from an external source (browser URL/history), not derived from own props/state
    applyMode(readMode(searchParams))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only resync on URL change, not every applyMode identity change
  }, [searchParams])

  useGameplayReset(
    !isPaused &&
      (mode === 'spatial' ||
        isFlipMode(mode) ||
        mode === 'kickoff' ||
        mode === 'arena' ||
        (mode === 'native-course' && !recoveryActive && nativeCourse.frame.phase !== 'falling')),
    () => {
      if (mode === 'spatial') spatial.handleReset()
      else if (isFlipMode(mode)) activeFlip.handleReset()
      else if (mode === 'kickoff') kickoff.handleReset()
      else if (mode === 'arena') resetArena()
      else if (mode === 'native-course') nativeCourse.handleReset()
    },
  )

  const ballControlsEnabled = !isPaused && (mode === 'arena' || mode === 'kickoff')
  const freePlayEnabled = !isPaused && mode === 'arena'
  const toggleBallCamera = () => setBallCamera((value) => !value)
  useGameplayReset(ballControlsEnabled, toggleBallCamera, 'ballCam')
  useGameplayReset(
    freePlayEnabled,
    () => {
      ballActionRef.current = 'roof'
    },
    'ballOnRoof',
  )
  useGameplayReset(
    freePlayEnabled,
    () => {
      ballActionRef.current = 'front'
    },
    'ballInFront',
  )
  useGameplayReset(
    freePlayEnabled,
    () => {
      ballActionRef.current = 'pass'
    },
    'ballPass',
  )
  useGameplayReset(
    freePlayEnabled,
    () => {
      ballActionRef.current = 'launch'
    },
    'ballLaunch',
  )
  useEffect(() => {
    if (!freePlayEnabled) ballActionRef.current = null
  }, [freePlayEnabled])

  // Manual mid-run respawn (Y/Triangle, keeps progress/timer, distinct from the full 'reset' above).
  // Native Course only; gated the same way `PhysicsVehicleController`'s own in-tick respawn-detection
  // gates the display phase it reads (`'ready'`/`'playing'` only, never mid-recovery or still loading).
  useGameplayReset(
    !isPaused &&
      mode === 'native-course' &&
      !recoveryActive &&
      (nativeCourse.frame.phase === 'ready' || nativeCourse.frame.phase === 'playing'),
    nativeCourse.handleManualRespawn,
    'respawn',
  )

  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0">
        <Scene cameraPreset="rear" indoor={mode === 'arena'}>
          <PerformanceMonitor
            onUpdate={setPerformanceStats}
            paused={isPaused}
            resetKey={`${environmentQuality}:${vehicleModel}`}
          />

          {mode === 'spatial' ? (
            <SpatialMovementScene
              state={spatial}
              vehicleRef={vehicleRef}
              bindings={bindings}
              deadzone={deadzone}
              controlSettings={controlSettings}
              practiceSettings={practiceSettings}
              cameraSettings={cameraSettings}
              vehicleModel={vehicleModel}
              isPaused={isPaused}
              interpolate={physicsInterpolation}
            />
          ) : mode === 'dodge' ? (
            <DodgeDirectionScene
              state={dodge}
              vehicleRef={vehicleRef}
              bindings={bindings}
              deadzone={deadzone}
              controlSettings={controlSettings}
              cameraSettings={cameraSettings}
              vehicleModel={vehicleModel}
              isPaused={isPaused}
              simulationSpeed={practiceSettings.simulationSpeed}
              interpolate={physicsInterpolation}
            />
          ) : isFlipMode(mode) ? (
            <FlipScene
              key={mode}
              state={activeFlip}
              vehicleRef={vehicleRef}
              bindings={bindings}
              deadzone={deadzone}
              controlSettings={controlSettings}
              cameraSettings={cameraSettings}
              vehicleModel={vehicleModel}
              isPaused={isPaused}
              simulationSpeed={practiceSettings.simulationSpeed}
              interpolate={physicsInterpolation}
            />
          ) : mode === 'kickoff' ? (
            <KickoffScene
              state={kickoff}
              vehicleRef={vehicleRef}
              bindings={bindings}
              deadzone={deadzone}
              controlSettings={controlSettings}
              cameraSettings={cameraSettings}
              vehicleModel={vehicleModel}
              isPaused={isPaused}
              simulationSpeed={practiceSettings.simulationSpeed}
              interpolate={physicsInterpolation}
              ballCamera={ballCamera}
            />
          ) : mode === 'arena' ? (
            <ArenaScene
              vehicleRef={vehicleRef}
              bindings={bindings}
              deadzone={deadzone}
              controlSettings={controlSettings}
              cameraSettings={cameraSettings}
              vehicleModel={vehicleModel}
              isPaused={isPaused}
              simulationSpeed={practiceSettings.simulationSpeed}
              infiniteBoost={practiceSettings.infiniteBoost}
              interpolate={physicsInterpolation}
              resetKey={arenaResetKey}
              onBoost={setArenaBoost}
              ballCamera={ballCamera}
              ballActionRef={ballActionRef}
              onBallActionResult={setArenaBallMessage}
            />
          ) : mode === 'air-roll' ? (
            <AirRollTrainingScene
              state={airRoll}
              vehicleRef={vehicleRef}
              bindings={bindings}
              deadzone={deadzone}
              aerialSensitivity={controlSettings.aerialSensitivity}
              vehicleModel={vehicleModel}
              isPaused={isPaused}
            />
          ) : (
            <NativeCourseScene
              state={nativeCourse}
              vehicleRef={vehicleRef}
              bindings={bindings}
              deadzone={deadzone}
              controlSettings={controlSettings}
              practiceSettings={practiceSettings}
              cameraSettings={cameraSettings}
              vehicleModel={vehicleModel}
              isPaused={isPaused}
              nozzleOffset={BOOST_NOZZLE_OFFSETS[vehicleModel]}
              interpolate={physicsInterpolation}
            />
          )}
        </Scene>
      </div>

      <PerformanceHUD stats={performanceStats} />

      {mode === 'air-roll' && !showOptions && <AirRollTrainingOverlay state={airRoll} />}

      {!showOptions && !recoveryActive && (
        <PracticeHUD
          elapsedSec={
            practiceSettings.showTimer
              ? mode === 'spatial'
                ? spatial.frame.elapsedMs / 1000
                : mode === 'native-course'
                  ? nativeCourse.frame.status.elapsedSec
                  : undefined
              : undefined
          }
          checkpointsPassed={
            mode === 'native-course' && practiceSettings.showCheckpoints
              ? nativeCourse.frame.status.checkpointsPassed
              : undefined
          }
          totalCheckpoints={
            mode === 'native-course' ? nativeCourse.frame.status.totalCheckpoints : undefined
          }
          fallCount={mode === 'native-course' ? nativeCourse.frame.fallCount : undefined}
          boost={
            mode === 'spatial'
              ? spatial.frame.telemetry?.boost
              : mode === 'native-course'
                ? nativeCourse.frame.telemetry?.boost
                : mode === 'dodge'
                  ? dodge.boost
                  : mode === 'arena'
                    ? arenaBoost
                    : undefined
          }
          orientationHint={mode === 'native-course' ? nativeCourse.orientationHint : undefined}
          simulationSpeed={practiceSettings.simulationSpeed}
          statusMessage={
            mode === 'native-course'
              ? nativeCourse.frame.phase === 'falling'
                ? `Recovery in ${Math.ceil(nativeCourse.frame.recoveryRemainingSec)}s`
                : nativeCourse.frame.phase === 'ready'
                  ? 'Ready to fly'
                  : undefined
              : undefined
          }
          onOptions={pauseMenu.open}
        />
      )}

      {showOptions && (
        <div className="pointer-events-auto absolute inset-0 z-20 bg-black/50">
          <div className="absolute inset-x-0 top-20 flex justify-center px-2 sm:top-24">
            <PracticeModeSelector mode={mode} onChange={handleModeChange} />
          </div>
          <div className="absolute inset-x-4 bottom-14 top-36 flex min-h-0 flex-col gap-4 sm:inset-x-6 md:top-44 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-8">
            <div className="flex shrink-0 flex-col items-center justify-center gap-3 text-white md:col-start-2">
              <h2 className="text-xl font-bold tracking-widest md:text-4xl">PAUSED</h2>
              <button
                type="button"
                data-pad-resume
                disabled={courseStillLoading}
                onClick={courseStillLoading ? undefined : pauseMenu.close}
                className="rounded-xl bg-blue-600 px-8 py-3 font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-blue-600"
              >
                {courseStillLoading ? 'Loading course…' : 'Resume training'}
              </button>
              <span className="text-xs text-white/70">Options / Esc to resume</span>
            </div>
            <div
              data-pad-options
              data-pad-scroll
              className="min-h-0 overflow-y-auto rounded-2xl border border-neutral-200 bg-white/95 p-4 shadow-xl md:col-start-3 md:w-full md:max-w-[360px] md:justify-self-end"
            >
              <h2 className="mb-3 text-base font-semibold">Practice options</h2>
              <SimulationSpeedControl />
              <div className="my-4 border-t border-neutral-200" />
              {mode === 'spatial' ? (
                <div className="flex flex-col gap-3">
                  <SpatialStats
                    position={spatial.position}
                    linearVelocity={spatial.linearVelocity}
                    target={spatial.frame.target}
                    reachedCount={spatial.frame.reachedCount}
                    elapsedMs={spatial.frame.elapsedMs}
                    hasJumped={spatial.frame.telemetry?.hasJumped ?? false}
                    hasDoubleJumped={spatial.frame.telemetry?.hasDoubleJumped ?? false}
                    isFlipping={spatial.frame.telemetry?.isFlipping ?? false}
                    onReset={spatial.handleReset}
                    showTimer={practiceSettings.showTimer}
                  />
                </div>
              ) : mode === 'dodge' ? (
                <div className="flex flex-col gap-3">
                  <DodgeTrainerPanel
                    difficulty={dodge.difficulty}
                    onDifficultyChange={dodge.handleDifficultyChange}
                    outcome={dodge.outcome}
                    sessionOutcomes={dodge.sessionOutcomes}
                    onNext={dodge.handleNext}
                  />
                </div>
              ) : isFlipMode(mode) ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap gap-1">
                    {FLIP_EXERCISES.map(({ id, label }) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={mode === id}
                        onClick={() => handleModeChange(id)}
                        className={`rounded-lg px-2 py-2 text-xs font-semibold ${mode === id ? 'bg-blue-600 text-white' : 'bg-neutral-100 text-neutral-700'}`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {renderFlipPanel()}
                </div>
              ) : mode === 'kickoff' ? (
                <div className="flex min-h-0 flex-col gap-2">
                  <button
                    type="button"
                    aria-pressed={ballCamera}
                    onClick={toggleBallCamera}
                    className="rounded-lg border border-neutral-200 px-3 py-2 text-sm font-semibold"
                  >
                    Ball Cam: {ballCamera ? 'On' : 'Off'}
                  </button>
                  <KickoffTrainerPanel state={kickoff} />
                </div>
              ) : mode === 'arena' ? (
                <div className="flex flex-col gap-3 text-sm">
                  <h3 className="font-bold">Arena Free Play</h3>
                  <p className="text-xs text-neutral-500">
                    Practice wall driving, ceiling shots, dribbles and aerials. Ball placements
                    require safe clearance from walls; roof, front and pass require an upright car
                    on the ground.
                  </p>
                  <button
                    type="button"
                    aria-pressed={practiceSettings.infiniteBoost}
                    onClick={() =>
                      setPracticeSetting('infiniteBoost', !practiceSettings.infiniteBoost)
                    }
                    className="rounded-lg border border-neutral-200 px-3 py-2 font-semibold"
                  >
                    Infinite boost: {practiceSettings.infiniteBoost ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    aria-pressed={ballCamera}
                    onClick={toggleBallCamera}
                    className="rounded-lg border border-neutral-200 px-3 py-2 font-semibold"
                  >
                    Ball Cam: {ballCamera ? 'On' : 'Off'}
                  </button>
                  <p className="text-xs text-neutral-500">
                    Free Play actions are available during gameplay. Change their bindings in
                    Settings → Controls.
                  </p>
                  <button
                    type="button"
                    data-pad-primary
                    onClick={resetArena}
                    className="rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white"
                  >
                    Reset car &amp; ball
                  </button>
                </div>
              ) : mode === 'air-roll' ? (
                <AirRollTrainerPanel state={airRoll} />
              ) : (
                <div className="flex flex-col gap-3">
                  <NativeCourseStats
                    status={nativeCourse.frame.status}
                    phase={nativeCourse.frame.phase}
                    fallCount={nativeCourse.frame.fallCount}
                    showTimer={practiceSettings.showTimer}
                    showCheckpoints={practiceSettings.showCheckpoints}
                    onReset={nativeCourse.handleReset}
                    orientationHint={nativeCourse.orientationHint}
                  />
                  <MenuStepper
                    label="Course type"
                    min={0}
                    max={1}
                    value={nativeCourse.courseSource === 'curated' ? 0 : 1}
                    format={(v) => (v === 0 ? 'Curated' : 'Procedural')}
                    onChange={(v) =>
                      nativeCourse.setCourseSource(v === 0 ? 'curated' : 'procedural')
                    }
                    wrap
                  />
                  {nativeCourse.courseSource === 'curated' && (
                    <CuratedCourseControls
                      activeMapId={nativeCourse.map.metadata.id}
                      onSelect={nativeCourse.switchNativeCourse}
                    />
                  )}
                  {nativeCourse.courseSource === 'procedural' && (
                    <ProceduralCourseControls
                      seed={nativeCourse.proceduralSeed}
                      onSeedChange={nativeCourse.setProceduralSeed}
                      onGenerate={nativeCourse.handleGenerateProceduralCourse}
                      onUseHandAuthored={nativeCourse.handleUseHandAuthoredCourse}
                      isProcedural={nativeCourse.isProceduralCourse}
                      error={nativeCourse.proceduralError}
                      requireOrientation={nativeCourse.requireOrientation}
                      onRequireOrientationChange={nativeCourse.setRequireOrientation}
                      ringCount={nativeCourse.proceduralRingCount}
                      onRingCountChange={nativeCourse.setProceduralRingCount}
                      difficulty={nativeCourse.proceduralDifficulty}
                      onDifficultyChange={nativeCourse.setProceduralDifficulty}
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {isFlipMode(mode) && !showOptions && (
        <div className="absolute right-4 top-20 max-w-xs sm:right-6 sm:top-24">
          <div
            {...(activeFlip.outcome ? { 'data-pad-result': '' } : {})}
            className={`${OVERLAY_CARD} p-4`}
          >
            {renderFlipPanel()}
          </div>
        </div>
      )}
      {mode === 'arena' && !showOptions && (
        <div className="pointer-events-none absolute bottom-16 right-4 top-20 w-56 max-w-[calc(100%-2rem)] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:right-6 sm:top-24">
          <div className={`${OVERLAY_CARD} pointer-events-auto flex flex-col gap-2 p-3 text-xs`}>
            <button
              type="button"
              aria-pressed={ballCamera}
              onClick={toggleBallCamera}
              className="rounded-md border border-neutral-200 px-2 py-2 font-semibold"
            >
              Ball Cam: {ballCamera ? 'On' : 'Off'}{' '}
              <span className="font-normal text-neutral-500">
                (
                {STANDARD_BUTTON_LABELS[bindings.buttons.ballCam] ??
                  `Button ${bindings.buttons.ballCam}`}{' '}
                · {bindings.keyboardButtons.ballCam.toUpperCase()})
              </span>
            </button>
            <div
              className="grid grid-cols-2 gap-1"
              role="group"
              aria-label="Free play ball controls"
            >
              {(
                [
                  { action: 'roof', binding: 'ballOnRoof', label: 'Ball on Roof' },
                  { action: 'front', binding: 'ballInFront', label: 'Ball in Front' },
                  { action: 'pass', binding: 'ballPass', label: 'Pass Ball' },
                  { action: 'launch', binding: 'ballLaunch', label: 'Launch Ball' },
                ] as const
              ).map((item) => (
                <button
                  key={item.action}
                  type="button"
                  onClick={() => {
                    ballActionRef.current = item.action
                  }}
                  className="rounded-md border border-neutral-200 px-2 py-2 text-xs font-semibold"
                >
                  {item.label}
                  <span className="block text-[10px] font-normal text-neutral-500">
                    {STANDARD_BUTTON_LABELS[bindings.buttons[item.binding]] ??
                      `Button ${bindings.buttons[item.binding]}`}{' '}
                    · {bindings.keyboardButtons[item.binding].toUpperCase()}
                  </span>
                </button>
              ))}
            </div>
            {arenaBallMessage && (
              <p role="status" className="text-[11px] text-neutral-600">
                {arenaBallMessage}
              </p>
            )}
          </div>
        </div>
      )}
      {mode === 'kickoff' && !showOptions && (
        <div className="absolute bottom-12 right-4 top-20 max-w-xs overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:right-6 sm:top-24">
          <div
            {...(kickoff.outcome ? { 'data-pad-result': '' } : {})}
            className={`${OVERLAY_CARD} flex flex-col gap-2 p-4`}
          >
            <button
              type="button"
              aria-pressed={ballCamera}
              onClick={toggleBallCamera}
              className="rounded-lg border border-neutral-200 px-3 py-2 text-sm font-semibold"
            >
              Ball Cam: {ballCamera ? 'On' : 'Off'}
            </button>
            <KickoffTrainerPanel state={kickoff} />
          </div>
        </div>
      )}
      {mode === 'dodge' && !showOptions && (
        <div
          data-pad-scroll
          className="pointer-events-auto absolute bottom-12 right-4 top-20 flex w-[calc(100%-2rem)] max-w-xs flex-col gap-4 overflow-y-auto sm:right-6 sm:top-24"
        >
          <div
            {...(dodge.outcome ? { 'data-pad-result': '' } : {})}
            className={`${OVERLAY_CARD} shrink-0 p-4`}
          >
            <DodgeTrainerPanel
              difficulty={dodge.difficulty}
              onDifficultyChange={dodge.handleDifficultyChange}
              outcome={dodge.outcome}
              sessionOutcomes={dodge.sessionOutcomes}
              onNext={dodge.handleNext}
            />
          </div>
        </div>
      )}
      {mode === 'native-course' &&
        !showOptions &&
        !recoveryActive &&
        nativeCourse.frame.status.completed && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div data-pad-result className={`${OVERLAY_CARD} w-full max-w-xs p-5 text-center`}>
              <h2 className="text-lg font-bold">Course complete!</h2>
              <p className="my-2 text-sm">
                {nativeCourse.frame.status.elapsedSec.toFixed(1)} s · {nativeCourse.frame.fallCount}{' '}
                falls
                {nativeCourse.frame.status.withinTime !== null &&
                  (nativeCourse.frame.status.withinTime ? ' · Within time' : ' · Over time')}
              </p>
              <button
                type="button"
                data-pad-primary
                onClick={nativeCourse.handleReset}
                className="group w-full rounded-lg bg-blue-600 p-2 text-white"
              >
                <span className="inline-flex items-center gap-2">
                  Restart course
                  {controllerId && (
                    <GamepadButtonIcon
                      controllerId={controllerId}
                      button="south"
                      className="!h-5 !w-5 !hidden group-focus:!inline-block"
                    />
                  )}
                </span>
              </button>
            </div>
          </div>
        )}
      {mode === 'native-course' && nativeCourse.frame.phase === 'awaiting-action' && (
        <FallRecoveryModal
          status={nativeCourse.frame.status}
          fallCount={nativeCourse.frame.fallCount}
          onAction={nativeCourse.handleRecoveryChoice}
        />
      )}
    </div>
  )
}
