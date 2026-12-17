import { SessionShell } from '../../session/SessionShell'
import { AirRollTrainingScene } from './AirRollTrainingMode'
import { useAirRollTrainingMode } from './useAirRollTrainingMode'
import { AirRollTrainingOverlay } from './AirRollTrainingOverlay'
import { AirRollTrainerPanel } from './AirRollTrainerPanel'

export function AirRollSession() {
  const airRoll = useAirRollTrainingMode()
  return (
    <SessionShell
      mode="air-roll"
      preparationIdentity={airRoll.subMode}
      onRestart={airRoll.handleNext}
      restartLabel="Next exercise"
      renderScene={({
        vehicleRef,
        bindings,
        deadzone,
        controlSettings,
        vehicleModel,
        isPaused,
      }) => (
        <AirRollTrainingScene
          state={airRoll}
          vehicleRef={vehicleRef}
          bindings={bindings}
          deadzone={deadzone}
          aerialSensitivity={controlSettings.aerialSensitivity}
          vehicleModel={vehicleModel}
          isPaused={isPaused}
        />
      )}
      pauseControls={<AirRollTrainerPanel state={airRoll} />}
      beforeHud={<AirRollTrainingOverlay state={airRoll} />}
    />
  )
}
