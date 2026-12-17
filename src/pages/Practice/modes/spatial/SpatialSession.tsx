import { SessionShell } from '../../session/SessionShell'
import { useSettingsStore } from '@/state/settingsStore'
import { SpatialMovementScene } from './SpatialMovementMode'
import { useSpatialMovementMode } from './useSpatialMovementMode'
import { SpatialStats } from './SpatialStats'

export function SpatialSession() {
  const spatial = useSpatialMovementMode()
  const practiceSettings = useSettingsStore((s) => s.practiceSettings)
  return (
    <SessionShell
      mode="spatial"
      onRestart={spatial.handleReset}
      actions={[{ button: 'reset', onPress: spatial.handleReset }]}
      hud={{
        elapsedSec: practiceSettings.showTimer ? spatial.frame.elapsedMs / 1000 : undefined,
        boost: spatial.frame.telemetry?.boost,
      }}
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
      )}
      pauseControls={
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
      }
    />
  )
}
