import { Suspense, type RefObject } from 'react'
import type { Group } from 'three'
import { useSettingsStore, type VehicleModelId } from '@/state/settingsStore'
import type { Vector3Tuple, Orientation } from '@/engine/types'
import type { VehicleRuntime } from '../vehicle/vehicleRuntime'
import { VehicleModel } from './VehicleModel'
import { VehicleModelGltf } from './VehicleModelGltf'
import { VehicleHitbox } from './VehicleHitbox'

interface VehicleProps {
  modelId: VehicleModelId
  orientation: Orientation
  velocity?: Vector3Tuple
  steering?: number
  simulationSpeed?: number

  vehicleRef?: RefObject<Group | null>
  telemetryRef?: RefObject<VehicleRuntime | null>
}

export function Vehicle({
  modelId,
  orientation,
  velocity,
  steering = 0,
  simulationSpeed = 1,
  vehicleRef,
  telemetryRef,
}: VehicleProps) {
  const vehicleSkin = useSettingsStore((s) => s.vehicleSkin)
  const showHitbox = useSettingsStore((s) => s.showHitbox)

  return (
    <>
      {/* Visual geometry used by the vehicle shadow projection. */}
      <group name="vehicle-visual">
        {modelId === 'procedural' ? (
          <VehicleModel orientation={orientation} />
        ) : (
          <Suspense fallback={null}>
            <VehicleModelGltf
              modelId={modelId}
              orientation={orientation}
              velocity={velocity}
              steering={steering}
              simulationSpeed={simulationSpeed}
              skin={vehicleSkin}
              vehicleRef={vehicleRef}
              telemetryRef={telemetryRef}
            />
          </Suspense>
        )}
      </group>

      {/* Debug geometry excluded from the shadow projection. */}
      {showHitbox && <VehicleHitbox orientation={orientation} />}
    </>
  )
}
