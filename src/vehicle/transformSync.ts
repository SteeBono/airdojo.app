import type { RefObject } from 'react'
import type { Group } from 'three'
import type { Orientation, Vector3Tuple } from '@/engine/types'

export function syncVehicleTransform(
  vehicleRef: RefObject<Group | null> | undefined,
  telemetry: {
    position: Vector3Tuple
    orientation: Orientation
  },
): void {
  const vehicle = vehicleRef?.current
  if (!vehicle) return

  vehicle.position.set(...telemetry.position)
  const [qx, qy, qz, qw] = telemetry.orientation.quaternion
  vehicle.quaternion.set(qx, qy, qz, qw)
}
