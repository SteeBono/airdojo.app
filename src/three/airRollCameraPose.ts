import type { Vector3Tuple } from '@/engine/types'

/** World-space height the vehicle is suspended at (scene units) — it must never rest on or clip
 * through the floor (`ReflectiveFloor` sits at y≈0), and the whole point of this mode is that the
 * vehicle floats rather than standing on the ground. `AirRollTrainingMode.tsx` positions the vehicle
 * (and its target indicator/axes helpers) at this same height so `AirRollCamera`'s look target stays
 * centered on it. */
export const AIR_ROLL_SUSPENDED_HEIGHT = 2.5

/** Pure, dependency-free camera pose — factored out of `AirRollCamera.tsx` (a separate file, since a
 * file exporting both a component and plain values/functions breaks React Fast Refresh) so the
 * height-sync contract with `AIR_ROLL_SUSPENDED_HEIGHT` (the specific bug this fixes was a camera
 * height that silently drifted out of sync with the vehicle's height) is covered by a plain unit test
 * (`airRollCameraPose.test.ts`) instead of only a comment, since this repo has no R3F component-test
 * harness to exercise the component itself. Matches `CameraRig`'s 'rear' preset framing (same
 * horizontal distance/elevation offset Air Roll Training has always used), just re-centered on the
 * vehicle's suspended height. */
export function getAirRollCameraPose(): {
  position: Vector3Tuple
  lookAt: Vector3Tuple
} {
  return {
    position: [0, AIR_ROLL_SUSPENDED_HEIGHT + 1.4, 8],
    lookAt: [0, AIR_ROLL_SUSPENDED_HEIGHT, 0],
  }
}
