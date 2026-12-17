import { SessionShell } from '../../session/SessionShell'
import type { ReactNode, ComponentProps } from 'react'
import { FlipScene } from './FlipMode'
import { useHalfFlipMode } from './useHalfFlipMode'
import { useForwardFlipMode } from './useForwardFlipMode'
import { HalfFlipTrainerPanel } from './HalfFlipTrainerPanel'
import { ForwardFlipTrainerPanel } from './ForwardFlipTrainerPanel'
import type { FlipMode } from '../../practiceModes'
import { OVERLAY_CARD } from '../../session/sessionPresentation'

function FlipSession({
  mode,
  state,
  panel,
}: {
  mode: FlipMode
  state: ComponentProps<typeof FlipScene>['state'] & { handleReset: () => void }
  panel: ReactNode
}) {
  return (
    <SessionShell
      mode={mode}
      onRestart={state.handleReset}
      actions={[{ button: 'reset', onPress: state.handleReset }]}
      resultVisible={Boolean(state.outcome)}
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
        <FlipScene
          state={state}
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
      )}
      pauseControls={<div className="flex flex-col gap-3">{panel}</div>}
      overlay={
        <div className="absolute right-4 top-20 max-w-xs sm:right-6 sm:top-24">
          <div
            {...(state.outcome ? { 'data-pad-result': '' } : {})}
            className={`${OVERLAY_CARD} p-4`}
          >
            {panel}
          </div>
        </div>
      }
    />
  )
}

export function HalfFlipSession() {
  const state = useHalfFlipMode()
  return (
    <FlipSession mode="half-flip" state={state} panel={<HalfFlipTrainerPanel state={state} />} />
  )
}

function ForwardFlipSession({ mode }: { mode: 'speed-flip' | 'diagonal-flip' }) {
  const state = useForwardFlipMode(mode)
  return (
    <FlipSession
      mode={mode}
      state={state}
      panel={<ForwardFlipTrainerPanel kind={mode} state={state} />}
    />
  )
}

export function SpeedFlipSession() {
  return <ForwardFlipSession mode="speed-flip" />
}

export function DiagonalFlipSession() {
  return <ForwardFlipSession mode="diagonal-flip" />
}
