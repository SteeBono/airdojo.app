import { SessionShell } from '../../session/SessionShell'
import { useCallback, useRef, useState } from 'react'
import { GameButton } from '@/ui/components/GameButton'
import { ToggleRow } from '@/ui/components/fields/SettingRows'
import { formatKeyboardBinding } from '@/input/keyboardBinding'
import { STANDARD_BUTTON_LABELS } from '@/input/bindings'
import { TrainingAssistControls } from '@/ui/settings/sections/TrainingAssistsSection'
import type { FreePlayBallAction } from '@/physics/freePlayBall'
import { useSettingsStore } from '@/state/settingsStore'
import { ArenaScene } from './ArenaMode'
import { OVERLAY_CARD, type SessionEntryProps } from '../../session/sessionPresentation'

export function ArenaSession({ ballCamera, toggleBallCamera }: SessionEntryProps) {
  const bindings = useSettingsStore((s) => s.bindings)
  const practiceSettings = useSettingsStore((s) => s.practiceSettings)
  const setPracticeSetting = useSettingsStore((s) => s.setPracticeSetting)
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
    ballActionRef.current = null
    setArenaBallMessage('')
    setInterceptionStatus('')
    setShotStatus('')
    setArenaResetKey((v) => v + 1)
    setArenaBoost(100)
  }, [])
  const clearBallAction = useCallback(() => {
    ballActionRef.current = null
  }, [])
  return (
    <SessionShell
      mode="arena"
      indoor
      hud={{ boost: arenaBoost }}
      onRestart={resetArena}
      onGameplayBlocked={clearBallAction}
      actions={[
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
            ballActionRef.current = 'roof'
          },
        },
        {
          button: 'ballInFront',
          onPress: () => {
            ballActionRef.current = 'front'
          },
        },
        {
          button: 'ballPass',
          onPress: () => {
            ballActionRef.current = 'pass'
          },
        },
        {
          button: 'ballLaunch',
          onPress: () => {
            ballActionRef.current = 'launch'
          },
        },
      ]}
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
          <p className="text-xs text-neutral-500">
            Practice wall driving, ceiling shots, dribbles and aerials. Ball placements require safe
            clearance from walls; roof, front and pass require an upright car on the ground.
          </p>
          <ToggleRow
            label="Infinite boost"
            checked={practiceSettings.infiniteBoost}
            onChange={(value) => setPracticeSetting('infiniteBoost', value)}
          />
          <ToggleRow label="Ball camera" checked={ballCamera} onChange={toggleBallCamera} />
          <TrainingAssistControls />
          {((vehicleTrajectoryMode !== 'off' && vehiclePredictionFullState === false) ||
            ((showInterception || showShot) && interceptionFullState === false)) && (
            <p className="text-xs text-amber-400" role="status">
              Older WASM: jump and dodge estimates or gentle contacts may be imprecise. Rebuild
              RocketSim for full support.
            </p>
          )}
          <p className="text-xs text-neutral-500">
            Free Play actions are available during gameplay. Change their bindings in Settings →
            Bindings.
          </p>
          <GameButton variant="primary" data-pad-primary onClick={resetArena}>
            Reset car &amp; ball
          </GameButton>
        </div>
      }
      overlay={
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
                · {formatKeyboardBinding(bindings.keyboardButtons.ballCam)})
              </span>
            </button>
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
      }
    />
  )
}
