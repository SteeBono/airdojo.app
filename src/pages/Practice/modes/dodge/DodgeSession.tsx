import { SessionShell } from '../../session/SessionShell'
import { DodgeDirectionScene } from './DodgeDirectionMode'
import { useDodgeDirectionMode } from './useDodgeDirectionMode'
import { DodgeTrainerPanel } from './DodgeTrainerPanel'
import { OVERLAY_CARD } from '../../session/sessionPresentation'

export function DodgeSession() {
  const dodge = useDodgeDirectionMode()
  return (
    <SessionShell
      mode="dodge"
      onRestart={dodge.handleNext}
      restartLabel="Next exercise"
      resultVisible={Boolean(dodge.outcome)}
      hud={{ boost: dodge.boost }}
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
      )}
      pauseControls={
        <div className="flex flex-col gap-3">
          <DodgeTrainerPanel
            difficulty={dodge.difficulty}
            onDifficultyChange={dodge.handleDifficultyChange}
            outcome={dodge.outcome}
            sessionOutcomes={dodge.sessionOutcomes}
            onNext={dodge.handleNext}
          />
        </div>
      }
      overlay={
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
      }
    />
  )
}
