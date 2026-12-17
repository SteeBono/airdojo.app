import { Scene } from '@/three/Scene'
import { Vehicle } from '@/three/Vehicle'
import { TargetIndicator } from '@/three/TargetIndicator'
import { AxesHelpers } from '@/three/AxesHelpers'
import { useSettingsStore } from '@/state/settingsStore'
import { useAmbientSceneStore } from '@/state/ambientSceneStore'

/** Only mounted by the final, interactive 3D lesson. */
export function OrientationLessonScene() {
  const vehicleModel = useSettingsStore((state) => state.vehicleModel)
  const { orientation, cameraPreset, target, showWorldAxes, showLocalAxes } = useAmbientSceneStore()

  return (
    <div className="pointer-events-auto absolute inset-0">
      <Scene cameraPreset={cameraPreset}>
        <group position={[0, 1, 0]}>
          <Vehicle modelId={vehicleModel} orientation={orientation} />
          {target && <TargetIndicator target={target} anchorPosition={[0, 1.8, 0]} />}
          {(showWorldAxes || showLocalAxes) && (
            <AxesHelpers
              world={showWorldAxes}
              orientation={showLocalAxes ? orientation : undefined}
            />
          )}
        </group>
      </Scene>
    </div>
  )
}
