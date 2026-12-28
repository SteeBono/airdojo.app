import { buildPack, type Difficulty, type ArenaShot } from '@/physics/arenaVariations'
import { completed, type DrillResult } from '@/physics/drillAttempt'
import { useUIStore } from '@/state/uiStore'
import { ShotList } from './ShotList'
import { orderShots, readProgress, saveProgress, nextShot, launchSpeed } from './shotOrder'
import { Link, useSearchParams } from 'react-router-dom'
import { ARENA_DRILLS } from '@/physics/arenaDrills'
import { controllerConfirm, useControllerId } from '@/input/gamepadIdentity'
import { gamepadManager } from '@/input/gamepad'
import { gameplayBlocked, requestGameplayRelease } from '@/input/gameplayInput'
import { GoalReplayControl } from '@/ui/settings/sections/GoalReplayControl'
import type { GoalClip } from '@/physics/goalReplay'
import { SessionShell } from '../../session/SessionShell'
import { useCallback, useEffect, useRef, useState } from 'react'
import { GameButton } from '@/ui/components/GameButton'
import { SliderRow, ToggleRow } from '@/ui/components/fields/SettingRows'
import { formatKeyboardBinding } from '@/input/keyboardBinding'
import { STANDARD_BUTTON_LABELS } from '@/input/bindings'
import { TrainingAssistControls } from '@/ui/settings/sections/TrainingAssistsSection'
import type { FreePlayBallAction } from '@/physics/freePlayBall'
import { useSettingsStore } from '@/state/settingsStore'
import { ArenaScene } from './ArenaMode'
import { OVERLAY_CARD, type SessionEntryProps } from '../../session/sessionPresentation'

const DRILL_CONTROLS = [
  { binding: 'ballOnRoof', label: 'Shot list' },
  { binding: 'ballInFront', label: 'Shuffle' },
  { binding: 'ballPass', label: 'Previous' },
  { binding: 'ballLaunch', label: 'Next' },
  { binding: 'reset', label: 'Retry' },
] as const

function AttemptFeedback({ result, onFinish }: { result: DrillResult; onFinish: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onFinish, 1000)
    return () => window.clearTimeout(timer)
  }, [onFinish])
  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/3 flex justify-center">
      <div
        role="status"
        className="rounded-lg bg-slate-950/95 px-6 py-3 text-center text-lg font-bold text-white"
      >
        {result} · {completed(result) ? 'Next shot' : 'Retry'}
      </div>
    </div>
  )
}

// Mounted only with the visible replay overlay. Ignore a jump held across the cut
// or a confirm held while closing the pause menu.
function SkipReplay({ onSkip }: { onSkip: () => void }) {
  const id = useControllerId()
  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.key.toLowerCase() !== 'x' ||
        gameplayBlocked()
      )
        return
      event.preventDefault()
      onSkip()
    }
    const pressed = () => Boolean(gamepadManager.getSnapshot().rawButtonsPressed[0])
    let previous = pressed()
    const unsubscribe = gamepadManager.subscribe(() => {
      const current = pressed()
      const edge = current && !previous
      previous = current
      if (edge && !gameplayBlocked()) onSkip()
    })
    window.addEventListener('keydown', keyDown)
    return () => {
      unsubscribe()
      window.removeEventListener('keydown', keyDown)
    }
  }, [onSkip])
  return (
    <button
      type="button"
      className="rounded-lg border border-white/25 px-4 py-2 text-sm font-semibold hover:bg-white/10"
      onClick={onSkip}
    >
      Skip replay
      <span className="block text-xs font-normal text-slate-300">
        {id ? `${controllerConfirm(id)} · ` : ''}X key
      </span>
    </button>
  )
}

export function ArenaSession({ ballCamera, toggleBallCamera }: SessionEntryProps) {
  const [params] = useSearchParams()
  const drill = ARENA_DRILLS.find((item) => item.id === params.get('drill'))
  const [pack] = useState(() => (drill ? buildPack(drill) : []))
  const [list, setList] = useState(pack)
  const [variant, setVariant] = useState(0)
  const [filter, setFilter] = useState<Difficulty>('All')
  const [shuffled, setShuffled] = useState(false)
  const [showList, setShowList] = useState(false)
  const [done, setDone] = useState(() =>
    drill ? readProgress(drill.id, pack.length) : new Set<number>(),
  )
  const [result, setResult] = useState<DrillResult | null>(null)
  const [timeLimit, setTimeLimit] = useState(8)
  const [remaining, setRemaining] = useState(8)
  const setup = list[variant]
  const defence = drill?.group === 'Defence'

  const [startedKey, setStartedKey] = useState(-1)
  const bindings = useSettingsStore((s) => s.bindings)
  const practiceSettings = useSettingsStore((s) => s.practiceSettings)
  const setPracticeSetting = useSettingsStore((s) => s.setPracticeSetting)
  const [celebration, setCelebration] = useState<GoalClip | null>(null)
  const [replay, setReplay] = useState<GoalClip | null>(null)
  const feedback = !!result && !celebration && !replay
  const replayProgress = useRef<HTMLDivElement>(null)
  const updateReplayProgress = useCallback((progress: number) => {
    replayProgress.current?.style.setProperty('transform', `scaleX(${progress})`)
  }, [])
  const [arenaResetKey, setArenaResetKey] = useState(0)
  const [arenaBoost, setArenaBoost] = useState(100)
  const assists = useSettingsStore((s) => s.trainingAssists)
  const toggleAssists = useSettingsStore((s) => s.toggleTrainingAssists)
  const setAssists = useSettingsStore((s) => s.setTrainingAssists)
  const showBallTrajectory = assists.enabled && assists.ball
  const vehicleTrajectoryMode = assists.enabled ? assists.vehicle : 'off'
  const showShot = assists.enabled && assists.shot
  const showInterception = assists.enabled && assists.interception
  const [vehiclePredictionFullState, setVehiclePredictionFullState] = useState<boolean | null>(null)
  const [shotStatus, setShotStatus] = useState('')
  const [interceptionStatus, setInterceptionStatus] = useState('')
  const [interceptionFullState, setInterceptionFullState] = useState<boolean | null>(null)
  const [arenaBallMessage, setArenaBallMessage] = useState('')
  const onInterceptionUnavailable = useCallback(() => {
    setAssists({ interception: false, shot: false })
    setShotStatus('')
    setInterceptionStatus('')
    setArenaBallMessage('Car and ball prediction is unavailable.')
  }, [setAssists])
  const ballActionRef = useRef<FreePlayBallAction | null>(null)
  const onPredictionUnavailable = useCallback(() => {
    setAssists({ ball: false })
    setArenaBallMessage('Ball trajectory prediction is unavailable.')
  }, [setAssists])
  const onVehiclePredictionUnavailable = useCallback(() => {
    setAssists({ vehicle: 'off' })
    setArenaBallMessage('Vehicle trajectory prediction is unavailable.')
  }, [setAssists])
  const resetArena = useCallback(() => {
    if (drill || replay || celebration) requestGameplayRelease()
    setRemaining(timeLimit)
    setResult(null)
    setCelebration(null)
    setReplay(null)
    ballActionRef.current = null
    setArenaBallMessage('')
    setInterceptionStatus('')
    setShotStatus('')
    setArenaResetKey((v) => v + 1)
    setArenaBoost(100)
  }, [replay, celebration, drill, timeLimit])
  const waiting = !!drill && startedKey !== arenaResetKey
  const grade = useCallback(
    (outcome: DrillResult) => {
      setResult(outcome)
      if (drill && setup && completed(outcome) && !done.has(setup.number)) {
        const updated = new Set(done).add(setup.number)
        setDone(updated)
        saveProgress(drill.id, updated)
      }
    },
    [drill, setup, done],
  )
  const finish = useCallback(() => {
    if (drill && completed(result)) setVariant(nextShot(list, variant, done))
    resetArena()
  }, [drill, list, variant, done, result, resetArena])

  function changeVariant(delta: number) {
    setVariant((value) => (value + delta + list.length) % list.length)
    resetArena()
  }
  function closeList() {
    requestGameplayRelease()
    setShowList(false)
  }
  function selectShot(shot: ArenaShot, level: Difficulty) {
    const next = level === filter ? list : orderShots(pack, level, shuffled)
    setList(next)
    setVariant(next.indexOf(shot))
    setFilter(level)
    closeList()
    useUIStore.getState().closePauseMenu()
    resetArena()
  }
  function shuffle() {
    if (!setup) return
    const next = orderShots(pack, filter, !shuffled)
    const at = next.indexOf(setup)
    setVariant(shuffled ? at : nextShot(next, at, done))
    setList(next)
    setShuffled(!shuffled)
    resetArena()
  }
  function drillControl(binding: (typeof DRILL_CONTROLS)[number]['binding']) {
    switch (binding) {
      case 'ballOnRoof':
        setShowList(true)
        break
      case 'ballInFront':
        shuffle()
        break
      case 'ballPass':
        changeVariant(-1)
        break
      case 'ballLaunch':
        changeVariant(1)
        break
      case 'reset':
        resetArena()
        break
    }
  }
  const clearBallAction = useCallback(() => {
    ballActionRef.current = null
  }, [])
  return (
    <>
      {showList && drill && setup && (
        <ShotList
          title={drill.title}
          shots={pack}
          level={filter}
          selected={setup}
          done={done}
          onClose={closeList}
          onSelect={selectShot}
        />
      )}
      <SessionShell
        mode="arena"
        modeLabel={drill?.title}
        indoor
        hud={
          replay
            ? { simulationSpeed: 1 }
            : {
                boost: arenaBoost,
                courseLabel: drill && setup ? '#' + setup.number + ' · ' + setup.name : undefined,
                statusMessage: waiting
                  ? 'Drive or boost to start'
                  : setup && !result
                    ? remaining + ' s'
                    : undefined,
              }
        }
        resultVisible={!!replay || !!celebration || feedback}
        onRestart={resetArena}
        onGameplayBlocked={clearBallAction}
        actions={
          replay
            ? []
            : celebration
              ? [{ button: 'reset', onPress: resetArena }]
              : feedback || showList
                ? []
                : [
                    { button: 'reset', onPress: resetArena },
                    {
                      button: 'trainingAssists',
                      onPress: () => {
                        setShotStatus('')
                        setInterceptionStatus('')
                        toggleAssists()
                      },
                    },
                    { button: 'ballCam', onPress: toggleBallCamera },
                    {
                      button: 'ballOnRoof',
                      onPress: () => {
                        if (drill) drillControl('ballOnRoof')
                        else ballActionRef.current = 'roof'
                      },
                    },
                    {
                      button: 'ballInFront',
                      onPress: () => {
                        if (drill) drillControl('ballInFront')
                        else ballActionRef.current = 'front'
                      },
                    },
                    {
                      button: 'ballPass',
                      onPress: () => {
                        if (drill) drillControl('ballPass')
                        else ballActionRef.current = 'pass'
                      },
                    },
                    {
                      button: 'ballLaunch',
                      onPress: () => {
                        if (drill) drillControl('ballLaunch')
                        else ballActionRef.current = 'launch'
                      },
                    },
                  ]
        }
        renderScene={({
          vehicleRef,
          bindings,
          deadzone,
          controlSettings,
          cameraSettings,
          vehicleModel,
          isPaused,
          practiceSettings,
          physicsInterpolation,
        }) => (
          <ArenaScene
            defence={defence}
            timeLimit={timeLimit}
            onTime={setRemaining}
            onResult={grade}
            setup={setup}
            waiting={waiting}
            onStart={() => setStartedKey(arenaResetKey)}
            replay={replay}
            replaySeconds={
              practiceSettings.goalReplayEnabled ? practiceSettings.goalReplaySeconds : 0
            }
            celebration={celebration}
            onCelebration={setCelebration}
            replayDelay={practiceSettings.goalReplayDelay}
            onReplayProgress={updateReplayProgress}
            onGoal={setReplay}
            onReplayEnd={finish}
            vehicleRef={vehicleRef}
            bindings={bindings}
            deadzone={deadzone}
            controlSettings={controlSettings}
            cameraSettings={cameraSettings}
            vehicleModel={vehicleModel}
            isPaused={isPaused || showList || feedback}
            simulationSpeed={practiceSettings.simulationSpeed}
            infiniteBoost={practiceSettings.infiniteBoost}
            interpolate={physicsInterpolation}
            resetKey={arenaResetKey}
            onBoost={setArenaBoost}
            ballCamera={ballCamera}
            ballActionRef={ballActionRef}
            onBallActionResult={setArenaBallMessage}
            showBallTrajectory={showBallTrajectory}
            onPredictionUnavailable={onPredictionUnavailable}
            vehicleTrajectoryMode={vehicleTrajectoryMode}
            onVehiclePredictionUnavailable={onVehiclePredictionUnavailable}
            onVehiclePredictionFidelity={setVehiclePredictionFullState}
            showInterception={showInterception}
            showShot={showShot}
            onShotStatus={setShotStatus}
            onInterceptionUnavailable={onInterceptionUnavailable}
            onInterceptionStatus={setInterceptionStatus}
            onInterceptionFidelity={setInterceptionFullState}
          />
        )}
        pauseControls={
          <div className="flex flex-col gap-3 text-sm">
            <Link className="game-back-link" to="/play/arena">
              Choose arena training
            </Link>
            {drill ? (
              <>
                <GameButton onClick={() => setShowList(true)}>
                  Shot list · {done.size} / {pack.length}
                </GameButton>
                <SliderRow
                  label="Attempt time"
                  min={5}
                  max={20}
                  step={1}
                  value={timeLimit}
                  format={(v) => v + ' s'}
                  onChange={(value) => {
                    setTimeLimit(value)
                    resetArena()
                    setRemaining(value)
                  }}
                  description="Changing the limit restarts the shot. The clock runs only during active play."
                />
                <p>
                  {defence
                    ? 'Touch the ball and keep it out of blue.'
                    : 'Score in the orange goal.'}{' '}
                  Success advances to the next unfinished shot. On a miss, retry the same shot.
                </p>
              </>
            ) : (
              <p className="text-xs text-neutral-500">
                Practice wall driving, ceiling shots, dribbles and aerials. Ball placements require
                safe clearance from walls; roof, front and pass require an upright car on the
                ground.
              </p>
            )}
            <ToggleRow
              label="Infinite boost"
              checked={practiceSettings.infiniteBoost}
              onChange={(value) => setPracticeSetting('infiniteBoost', value)}
            />
            <ToggleRow label="Ball camera" checked={ballCamera} onChange={toggleBallCamera} />
            <GoalReplayControl />
            <TrainingAssistControls />
            {((vehicleTrajectoryMode !== 'off' && vehiclePredictionFullState === false) ||
              ((showInterception || showShot) && interceptionFullState === false)) && (
              <p className="text-xs text-amber-400" role="status">
                Older WASM: jump and dodge estimates or gentle contacts may be imprecise. Rebuild
                RocketSim for full support.
              </p>
            )}
            {drill ? (
              <p>
                Use Pass Ball and Launch Ball to switch positions. Reset repeats the same setup.
              </p>
            ) : (
              <p className="text-xs text-neutral-500">
                Free Play actions are available during gameplay. Change their bindings in Settings →
                Bindings.
              </p>
            )}
            <GameButton variant="primary" data-pad-primary onClick={resetArena}>
              {drill ? 'Retry setup' : 'Reset car & ball'}
            </GameButton>
          </div>
        }
        overlay={
          feedback && result ? (
            <AttemptFeedback result={result} onFinish={finish} />
          ) : replay ? (
            <div className="pointer-events-none absolute inset-x-4 bottom-8 flex justify-center">
              <section
                aria-label="Goal replay"
                className="pointer-events-auto w-full max-w-xl overflow-hidden rounded-xl border border-white/20 bg-slate-950/90 text-white shadow-xl"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div role="status">
                    <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-sky-300">
                      Replay · {replay.seconds.toFixed(1)} s
                    </p>
                    <p className="text-xl font-bold">
                      {replay.outcome}{' '}
                      <span className="ml-2 text-sm font-medium text-slate-300">
                        {replay.speedKmh} km/h
                      </span>
                    </p>
                  </div>
                  <SkipReplay onSkip={finish} />
                </div>
                <div className="h-1 bg-white/10">
                  <div
                    ref={replayProgress}
                    className="h-full origin-left bg-sky-400"
                    style={{ transform: 'scaleX(0)' }}
                  />
                </div>
              </section>
            </div>
          ) : celebration ? (
            <div
              role="status"
              aria-label="Goal celebration"
              className="pointer-events-none absolute inset-x-0 top-[15%] text-center text-white drop-shadow-lg"
            >
              <span className="rounded-full bg-slate-950/80 px-5 py-2 text-sm font-bold uppercase tracking-widest">
                {celebration.outcome} · {celebration.speedKmh} km/h
              </span>
            </div>
          ) : (
            <div className="pointer-events-none absolute bottom-16 right-4 top-20 w-56 max-w-[calc(100%-2rem)] overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:right-6 sm:top-24">
              <div
                className={`${OVERLAY_CARD} pointer-events-auto flex flex-col gap-2 p-3 text-xs`}
              >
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
                    · {formatKeyboardBinding(bindings.keyboardButtons.ballCam)})
                  </span>
                </button>
                {drill && setup ? (
                  <div className="grid grid-cols-2 gap-1" role="group" aria-label="Drill controls">
                    <div className="col-span-full mb-1">
                      <p className="font-semibold text-sky-300">
                        {setup.level} · {launchSpeed(setup)} km/h · {done.size}/{pack.length} ✓
                      </p>
                      <p>{drill.description}</p>
                      {filter !== 'All' && (
                        <p>
                          {filter} only · {list.length} shots
                        </p>
                      )}
                    </div>
                    {DRILL_CONTROLS.map(({ binding, label }) => (
                      <button
                        key={binding}
                        type="button"
                        className={
                          'rounded-md border border-neutral-200 px-2 py-2 text-xs font-semibold ' +
                          (binding === 'reset' ? 'col-span-full' : '')
                        }
                        aria-pressed={binding === 'ballInFront' ? shuffled : undefined}
                        onClick={() => drillControl(binding)}
                      >
                        {label}
                        {binding === 'ballInFront' ? (shuffled ? ' On' : ' Off') : ''}
                        <span className="block text-[10px] font-normal text-neutral-500">
                          {STANDARD_BUTTON_LABELS[bindings.buttons[binding]] ??
                            'Button ' + bindings.buttons[binding]}{' '}
                          · {formatKeyboardBinding(bindings.keyboardButtons[binding])}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div
                    className="grid grid-cols-2 gap-1"
                    role="group"
                    aria-label="Free play ball controls"
                  >
                    {(
                      [
                        {
                          action: 'roof',
                          binding: 'ballOnRoof',
                          label: 'Ball on Roof',
                        },
                        {
                          action: 'front',
                          binding: 'ballInFront',
                          label: 'Ball in Front',
                        },
                        {
                          action: 'pass',
                          binding: 'ballPass',
                          label: 'Pass Ball',
                        },
                        {
                          action: 'launch',
                          binding: 'ballLaunch',
                          label: 'Launch Ball',
                        },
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
                          · {formatKeyboardBinding(bindings.keyboardButtons[item.binding])}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {showInterception && (
                  <p className="text-[11px] font-semibold" aria-label="Interception forecast">
                    {interceptionStatus || 'Interception prediction enabled'}
                  </p>
                )}
                {showShot && shotStatus && (
                  <p className="text-xs font-semibold tabular-nums" aria-label="Shot forecast">
                    {shotStatus}
                  </p>
                )}
                {arenaBallMessage && (
                  <p role="status" className="text-[11px] text-neutral-600">
                    {arenaBallMessage}
                  </p>
                )}
              </div>
            </div>
          )
        }
      />
    </>
  )
}
