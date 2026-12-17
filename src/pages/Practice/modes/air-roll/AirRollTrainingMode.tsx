import { ScenePreparation } from '@/three/ScenePreparation'
import { useEffect } from 'react'
import type { RefObject } from 'react'
import type { Group } from 'three'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import { DEFAULT_ANGULAR_TOLERANCE_DEG } from '@/engine/conventions'
import { AirRollCamera } from '@/three/AirRollCamera'
import { AIR_ROLL_SUSPENDED_HEIGHT } from '@/three/airRollCameraPose'
import { Vehicle } from '@/three/Vehicle'
import { TargetIndicator } from '@/three/TargetIndicator'
import { ExerciseSampler } from '@/three/ExerciseSampler'
import { AirRollStickRotationDriver } from '@/three/AirRollStickRotationDriver'
import { DynamicRotationDriver } from '@/three/DynamicRotationDriver'
import type { Bindings } from '@/input/bindings'
import type { VehicleModelId } from '@/state/settingsStore'
import {
  AIR_ROLL_STEP_DEGREES,
  AIR_ROLL_TARGET_CHANGE_INTERVAL_SEC,
  type AirRollTrainingModeState,
} from './useAirRollTrainingMode'
import { TARGET_OPTIONS } from '@/engine/targetOptions'

/** Local-space height (within the `AIR_ROLL_SUSPENDED_HEIGHT` group below) the
 * target-direction arrow is anchored at: above the vehicle's roof so the
 * arrow is never drawn through the car itself, per the user's request to move
 * it off the vehicle entirely. Picked relative to `AirRollCamera`'s own
 * +1.4 look-height offset (airRollCameraPose.ts) so it reads clearly without
 * sitting right on the camera's sightline. */
const DIRECTION_INDICATOR_HEIGHT = 1.8

interface AirRollTrainingSceneProps {
  state: AirRollTrainingModeState
  vehicleRef: RefObject<Group | null>
  bindings: Bindings
  deadzone: number
  aerialSensitivity: number
  vehicleModel: VehicleModelId
  isPaused: boolean
}

/** The R3F scene-graph half of Air Roll Training: everything that must live inside `<Scene>`. */
export function AirRollTrainingScene({
  state,
  vehicleRef,
  bindings,
  deadzone,
  aerialSensitivity,
  vehicleModel,
  isPaused,
}: AirRollTrainingSceneProps) {
  useEffect(() => {
    if (
      state.subMode !== 'dynamic' ||
      state.targetMode !== 'changing' ||
      !state.dynamicRunning ||
      isPaused
    ) {
      return
    }
    const id = setInterval(() => {
      state.setDynamicTargetIndex((i) => (i + 1) % TARGET_OPTIONS.length)
    }, AIR_ROLL_TARGET_CHANGE_INTERVAL_SEC * 1000)
    return () => clearInterval(id)
    // `state.setDynamicTargetIndex` is `useState`'s own setter (referentially
    // stable); depending on the whole `state` object would re-run this
    // effect every render, since `useAirRollTrainingMode` returns a fresh
    // object each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.subMode, state.targetMode, state.dynamicRunning, isPaused, state.setDynamicTargetIndex])

  return (
    <>
      {/* Dedicated fixed camera, not ChaseCamera: the vehicle never translates in this mode, so
          there is nothing to follow (see AirRollCamera.tsx's own doc comment for the staleness bug
          this fixes). Rendered unconditionally so it mounts/unmounts with the mode itself, same as
          ChaseCamera does for every other mode. */}
      <AirRollCamera />

      {/* Suspended well above the floor (`ReflectiveFloor` sits at y≈0); this mode's whole point is
          a floating vehicle, not one resting on the ground. Everything (vehicle, target indicator)
          lives inside this one group so they stay aligned with each other, just translated up
          together; `AirRollCamera`'s look target is centered on this same height. */}
      <group position={[0, AIR_ROLL_SUSPENDED_HEIGHT, 0]}>
        {state.subMode === 'static' ? (
          <>
            {}
            <AirRollStickRotationDriver
              key={`static-driver-${state.exerciseIndex}`}
              bindings={bindings}
              deadzone={deadzone}
              aerialSensitivity={aerialSensitivity}
              running={!isPaused && state.outcome === null}
              startOrientation={state.exercise.startOrientation}
              vehicleRef={vehicleRef}
            />

            <group ref={vehicleRef} position={[0, 0, 0]}>
              <Vehicle
                modelId={vehicleModel}
                orientation={IDENTITY_ORIENTATION}
                vehicleRef={vehicleRef}
              />
            </group>
            <TargetIndicator
              target={state.exercise.target}
              anchorPosition={[0, DIRECTION_INDICATOR_HEIGHT, 0]}
            />
            <ExerciseSampler
              key={`static-sampler-${state.exerciseIndex}`}
              bindings={bindings}
              deadzone={deadzone}
              running={!isPaused && state.outcome === null}
              timeLimitMs={state.exercise.timeLimitMs}
              onResolved={state.handleResolved}
            />
          </>
        ) : (
          <>
            {/* Mounted first so its imperative vehicleRef write lands before
                VehicleModelGltf's own wheel-spin useFrame reads it this same
                frame (mount-order-based sequencing, same convention as every other
                migrated mode). */}
            <DynamicRotationDriver
              key={`dynamic-driver-${state.dynamicResetKey}`}
              bindings={bindings}
              deadzone={deadzone}
              running={state.dynamicRunning && !isPaused}
              rotationMode={state.rotationMode}
              speedMode={state.speedMode}
              rollRateDegPerSec={state.rollRateDegPerSec}
              rollDirection={state.rollDirection}
              jumpIntervalSec={state.rollRateDegPerSec}
              stepDegrees={AIR_ROLL_STEP_DEGREES}
              stepTrigger={state.stepTrigger}
              target={state.dynamicTarget}
              angularToleranceDeg={DEFAULT_ANGULAR_TOLERANCE_DEG}
              vehicleRef={vehicleRef}
              onFrame={state.publishDynamicFrame}
            />

            <group ref={vehicleRef} position={[0, 0, 0]}>
              <Vehicle
                modelId={vehicleModel}
                orientation={IDENTITY_ORIENTATION}
                vehicleRef={vehicleRef}
              />
            </group>
            <TargetIndicator
              target={state.dynamicTarget}
              anchorPosition={[0, DIRECTION_INDICATOR_HEIGHT, 0]}
            />
          </>
        )}
      </group>
      <ScenePreparation />
    </>
  )
}
