import { Link } from 'react-router-dom'
import { SessionShell } from '../../session/SessionShell'
import { ToggleRow } from '@/ui/components/fields/SettingRows'
import { KickoffScene } from './KickoffMode'
import { useKickoffMode } from './useKickoffMode'
import { KickoffTrainerPanel } from './KickoffTrainerPanel'
import { OVERLAY_CARD } from '../../session/sessionPresentation'
import type { SessionEntryProps } from '../../session/sessionPresentation'

export function KickoffSession({ ballCamera, toggleBallCamera }: SessionEntryProps) {
  const kickoff = useKickoffMode()
  return (
    <SessionShell
      mode="kickoff"
      indoor
      onRestart={kickoff.handleReset}
      actions={[
        { button: 'reset', onPress: kickoff.handleReset },
        { button: 'ballCam', onPress: toggleBallCamera },
      ]}
      resultVisible={Boolean(kickoff.outcome)}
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
      )}
      pauseControls={
        <div className="flex min-h-0 flex-col gap-2">
          <Link className="game-back-link" to="/play/arena">
            Choose arena training
          </Link>
          <ToggleRow label="Ball camera" checked={ballCamera} onChange={toggleBallCamera} />
          <KickoffTrainerPanel state={kickoff} />
        </div>
      }
      overlay={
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
      }
    />
  )
}
