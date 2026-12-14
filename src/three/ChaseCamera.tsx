import { gameplayBlocked } from '@/input/gameplayInput'
import { useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { MathUtils, PerspectiveCamera as ThreePerspectiveCamera, Vector3, type Group } from 'three'
import { getLocalAxes } from '@/engine/orientation'
import type { Orientation, Vector3Tuple } from '@/engine/types'
import type { Bindings } from '@/input/bindings'
import { UU_TO_SCENE } from '@/physics/coordinates'
import type { CameraSettings } from '@/state/settingsStore'
import type { VehicleRuntime } from '../vehicle/vehicleRuntime'
import {
  INITIAL_SWIVEL_STATE,
  normalizeAngle,
  updateSwivel,
  type SwivelState,
} from './cameraSwivel'
import {
  advanceCameraMode,
  type CameraModeTransition,
  type CameraOrbitPose,
} from './ballCameraPose'
import {
  CAMERA_REFERENCE_ASPECT,
  horizontalToVerticalFov,
  verticalToHorizontalFov,
  solveEmpiricalBallCamera,
  type EmpiricalBallCameraTracking,
} from './empiricalBallCamera'
import { cameraTelemetry } from './cameraTelemetryRecorder'
import {
  empiricalAirborneHeading,
  empiricalCarArm,
  empiricalGroundTrackingRate,
  stepCarCameraDynamics,
  type CarCameraDynamics,
} from './empiricalCarCamera'
import { arenaCameraHeight, arenaCameraPitch } from './cameraOrbitSafety'
import { useFrameSync } from './useFrameSync'
import { FRAME_PRIORITIES } from './framePriorities'

interface ChaseCameraProps {
  vehicleRef: RefObject<Group | null>
  telemetryRef: RefObject<VehicleRuntime | null>

  bindings: Bindings
  deadzone: number
  cameraSettings: CameraSettings
  /** Scene-unit override for `cameraSettings.distance`'s uu->scene conversion — only Dodge Direction mode uses this, for a tighter framing than the shared camera preset. */
  distance?: number
  /** Scene-unit override for `cameraSettings.height`'s uu->scene conversion — see `distance`. */
  height?: number

  freeze?: boolean

  disableSpeedDistance?: boolean
  ballCamera?: boolean
  ballRef?: RefObject<Group | null>
}

const MIN_AIRBORNE_TRACKING_SPEED = 350 * UU_TO_SCENE
const FULL_AIRBORNE_TRACKING_SPEED = 1000 * UU_TO_SCENE
const AIRBORNE_TRACKING_RATE = 1.5

/** Exponential-decay rate floor/ceiling so `stiffness` (0-1) maps to a sensible follow-smoothing range at any frame rate. */
const MIN_STIFFNESS_RATE = 0.5
const MAX_STIFFNESS_RATE = 14

export const SHAKE_FREQUENCY_HZ = 18
export const SHAKE_MAX_AMPLITUDE_SCENE = 0.045

const SPEED_DISTANCE_START = 0
const SPEED_DISTANCE_END = 2300 * UU_TO_SCENE
const SPEED_DISTANCE_MAX_RATIO = 0.35
const SPEED_DISTANCE_SMOOTHING = 6

export function ChaseCamera({
  vehicleRef,
  telemetryRef,
  bindings,
  deadzone,
  cameraSettings,
  distance,
  height,
  freeze = false,
  disableSpeedDistance = false,
  ballCamera = false,
  ballRef,
}: ChaseCameraProps) {
  const camera = useThree((state) => state.camera)
  const smoothedYawRef = useRef<number | null>(null)
  const swivelRef = useRef<SwivelState>(INITIAL_SWIVEL_STATE)
  const shakeClockRef = useRef(0)
  const speedDistanceOffsetRef = useRef(0)
  const carDynamicsRef = useRef<CarCameraDynamics | null>(null)
  const carDynamicsContextRef = useRef<{
    vehicle: Group
    respawnId: number | undefined
    empirical: boolean
  } | null>(null)
  const empiricalTrackingRef = useRef<EmpiricalBallCameraTracking | null>(null)
  const ballCameraContextRef = useRef<{
    vehicle: Group
    ball: Group
    respawnId: number | undefined
  } | null>(null)
  const modeTransitionRef = useRef<CameraModeTransition | null>(null)

  const snapshotRef = useFrameSync(bindings, deadzone, () => {}, FRAME_PRIORITIES.CAMERA)

  useFrame((state, delta) => {
    if (freeze) return
    if (gameplayBlocked()) return
    const dtSec = Math.min(delta, 1 / 15)

    const vehicle = vehicleRef.current
    const telemetry = telemetryRef.current
    if (!vehicle) return

    const positionTuple: Vector3Tuple = [vehicle.position.x, vehicle.position.y, vehicle.position.z]

    const orientationSource: Orientation = {
      quaternion: [
        vehicle.quaternion.x,
        vehicle.quaternion.y,
        vehicle.quaternion.z,
        vehicle.quaternion.w,
      ],
    }

    const velocityTuple: Vector3Tuple = telemetry
      ? [telemetry.velocity.x, telemetry.velocity.y, telemetry.velocity.z]
      : [0, 0, 0]

    const grounded = telemetry ? telemetry.isOnGround : false
    const empiricalCar = !!ballRef?.current
    const carContext = carDynamicsContextRef.current
    if (
      !carContext ||
      carContext.vehicle !== vehicle ||
      carContext.respawnId !== telemetry?.respawnId ||
      carContext.empirical !== empiricalCar
    ) {
      if (empiricalCar || carContext?.empirical) {
        if (
          !carContext ||
          carContext.vehicle !== vehicle ||
          carContext.respawnId !== telemetry?.respawnId
        ) {
          swivelRef.current = INITIAL_SWIVEL_STATE
        }
        smoothedYawRef.current = null
        carDynamicsRef.current = null
        speedDistanceOffsetRef.current = 0
        modeTransitionRef.current = null
      }
      carDynamicsContextRef.current = {
        vehicle,
        respawnId: telemetry?.respawnId,
        empirical: empiricalCar,
      }
    }

    const target = new Vector3(...positionTuple)

    const { forward } = getLocalAxes(orientationSource)
    const flatForward = new Vector3(forward.x, 0, forward.z)

    const flatVelocity = new Vector3(velocityTuple[0], 0, velocityTuple[2])

    // Gradually increase camera distance at high vehicle speeds.
    const speed = Math.hypot(...velocityTuple)

    const stiffnessRate =
      MIN_STIFFNESS_RATE + cameraSettings.stiffness * (MAX_STIFFNESS_RATE - MIN_STIFFNESS_RATE)

    let desiredYaw: number | null = null
    let trackingRate = empiricalCar
      ? empiricalGroundTrackingRate(cameraSettings.stiffness)
      : stiffnessRate

    if (smoothedYawRef.current === null || grounded) {
      // Ground: follow the car's facing direction.
      if (flatForward.lengthSq() > 1e-6) {
        desiredYaw = Math.atan2(flatForward.x, flatForward.z)
      }
    } else if (empiricalCar) {
      const airborne = empiricalAirborneHeading(flatVelocity.x, flatVelocity.z, UU_TO_SCENE)
      if (airborne) {
        desiredYaw = airborne.yaw
        trackingRate = airborne.rate
      }
    } else if (speed > MIN_AIRBORNE_TRACKING_SPEED) {
      // Air: gradually follow the direction of travel.
      desiredYaw = Math.atan2(flatVelocity.x, flatVelocity.z)

      const speedFactor = Math.min(
        1,
        (speed - MIN_AIRBORNE_TRACKING_SPEED) /
          (FULL_AIRBORNE_TRACKING_SPEED - MIN_AIRBORNE_TRACKING_SPEED),
      )

      trackingRate = AIRBORNE_TRACKING_RATE * speedFactor
    }

    if (desiredYaw !== null) {
      if (smoothedYawRef.current === null) {
        smoothedYawRef.current = desiredYaw
      } else {
        const followFactor = 1 - Math.exp(-trackingRate * dtSec)

        const yawDelta = normalizeAngle(desiredYaw - smoothedYawRef.current)

        smoothedYawRef.current = normalizeAngle(smoothedYawRef.current + yawDelta * followFactor)
      }
    }

    const yaw = smoothedYawRef.current ?? 0

    const baseDir = new Vector3(Math.sin(yaw), 0, Math.cos(yaw))

    // Right-stick swivel + rear view.
    const snapshot = snapshotRef.current
    swivelRef.current = updateSwivel(swivelRef.current, {
      stickX: snapshot.cameraStick.x,
      stickY: snapshot.cameraStick.y,
      swivelSpeed: cameraSettings.swivelSpeed,
      transitionSpeed: cameraSettings.transitionSpeed,
      invertSwivel: cameraSettings.invertSwivel,
      dtSec,
    })
    const effectiveAzimuth =
      swivelRef.current.azimuthOffsetRad + (snapshot.buttons.rearView ? Math.PI : 0)

    const sceneDistance = distance ?? cameraSettings.distance * UU_TO_SCENE
    const sceneHeight = height ?? cameraSettings.height * UU_TO_SCENE

    // Progressively increase camera distance as the vehicle gains speed.
    const speedDistanceFactor = MathUtils.clamp(
      (speed - SPEED_DISTANCE_START) / (SPEED_DISTANCE_END - SPEED_DISTANCE_START),
      0,
      1,
    )

    const targetDistanceOffset = disableSpeedDistance
      ? 0
      : sceneDistance * SPEED_DISTANCE_MAX_RATIO * speedDistanceFactor

    // Frame-rate-independent smoothing for acceleration and deceleration.
    speedDistanceOffsetRef.current = MathUtils.damp(
      speedDistanceOffsetRef.current,
      targetDistanceOffset,
      SPEED_DISTANCE_SMOOTHING,
      dtSec,
    )

    let effectiveDistance = sceneDistance + speedDistanceOffsetRef.current
    let effectiveHeight = sceneHeight
    let effectivePitch = (cameraSettings.angle * Math.PI) / 180
    let effectiveFov = cameraSettings.fov
    if (empiricalCar) {
      const signedSpeedUU =
        (velocityTuple[0] * baseDir.x + velocityTuple[2] * baseDir.z) / UU_TO_SCENE
      carDynamicsRef.current = stepCarCameraDynamics(
        {
          signedSpeedUU,
          speedUU: speed / UU_TO_SCENE,
          stiffness: cameraSettings.stiffness,
          isSupersonic: telemetry?.isSupersonic ?? false,
          disableSpeedDistance,
          dtSec,
        },
        carDynamicsRef.current,
      )
      const arm = empiricalCarArm(
        sceneDistance,
        sceneHeight,
        cameraSettings.angle,
        UU_TO_SCENE,
        carDynamicsRef.current,
      )
      effectiveDistance = arm.distance
      effectiveHeight = arm.height
      effectivePitch = arm.pitch
      effectiveFov = verticalToHorizontalFov(
        horizontalToVerticalFov(cameraSettings.fov, CAMERA_REFERENCE_ASPECT) +
          carDynamicsRef.current.verticalFovOffsetDeg,
        CAMERA_REFERENCE_ASPECT,
      )
    }

    // Orbit the base "behind the car" direction by azimuth (around world-up)
    // and elevation (arcs the camera up/down, not just the look direction).
    const cosAz = Math.cos(effectiveAzimuth)
    const sinAz = Math.sin(effectiveAzimuth)
    const swiveledDir = new Vector3(
      baseDir.x * cosAz - baseDir.z * sinAz,
      0,
      baseDir.x * sinAz + baseDir.z * cosAz,
    )
    const elevation = swivelRef.current.elevationOffsetRad
    const horizontalScale = Math.cos(elevation)
    const verticalOffset = Math.sin(elevation) * effectiveDistance

    const behind = swiveledDir.clone().multiplyScalar(-effectiveDistance * horizontalScale)

    let camX = target.x + behind.x
    let camY = target.y + effectiveHeight + verticalOffset
    let camZ = target.z + behind.z

    let cameraPitch = effectivePitch - elevation
    let lookX = swiveledDir.x
    let lookZ = swiveledDir.z
    let horizontalFov = effectiveFov

    const ball = ballRef?.current
    let recordedCarPose: CameraOrbitPose | null = null
    let recordedInput: object | null = null
    let recordedPose: CameraOrbitPose | null = null
    if (ball) {
      const context = ballCameraContextRef.current
      // Reset tracking on a new vehicle, ball or respawn. Do not retain an orbit from an unrelated spawn or model.
      if (
        !context ||
        context.vehicle !== vehicle ||
        context.ball !== ball ||
        context.respawnId !== telemetry?.respawnId
      ) {
        empiricalTrackingRef.current = null
        modeTransitionRef.current = null
        ballCameraContextRef.current = {
          vehicle,
          ball,
          respawnId: telemetry?.respawnId,
        }
      }
      const carPose = {
        yaw: normalizeAngle(yaw - effectiveAzimuth),
        pitch: arenaCameraPitch(cameraPitch),
        distance: effectiveDistance * horizontalScale,
        height: arenaCameraHeight(target.y, effectiveHeight + verticalOffset, UU_TO_SCENE),
        horizontalFov,
      }
      const ballInput = {
        car: target,
        ball: ball.position,
        velocity: {
          x: velocityTuple[0],
          y: velocityTuple[1],
          z: velocityTuple[2],
        },
        uuToScene: UU_TO_SCENE,
        distance: sceneDistance,
        height: sceneHeight,
        angleDeg: cameraSettings.angle,
        // Each solver owns its dynamic FOV. Never feed the Car Cam offset
        // into Ball Cam, which applies its own speed and supersonic offsets.
        horizontalFov: cameraSettings.fov,
        stiffness: cameraSettings.stiffness,
        // Orbit poses and mode transitions use horizontal FOV at the 16:9
        // reference, not the live viewport. Resizing must not change framing.
        aspect: CAMERA_REFERENCE_ASPECT,
        fallbackYaw: yaw,
        azimuth: swivelRef.current.azimuthOffsetRad,
        elevation,
        dtSec,
        disableSpeedDistance,
      }
      const solved = solveEmpiricalBallCamera({
        ...ballInput,
        previousTracking: empiricalTrackingRef.current,
        isSupersonic: telemetry?.isSupersonic,
      })
      empiricalTrackingRef.current = solved.tracking
      const ballPose = solved.pose

      if (cameraTelemetry.running) {
        recordedCarPose = { ...carPose }
        recordedInput = {
          ...ballInput,
          car: target.toArray(),
          ball: ball.position.toArray(),
          velocity: velocityTuple,
          isSupersonic: telemetry?.isSupersonic,
          respawnId: telemetry?.respawnId,
        }
        recordedPose = { ...ballPose }
      }

      // Rear view is the original car camera turned around, even in Ball Cam.
      // It temporarily bypasses the mode blend without changing the toggle.
      if (snapshot.buttons.rearView) {
        modeTransitionRef.current = null
      } else {
        const mode = ballCamera ? 'ball' : 'car'
        modeTransitionRef.current = advanceCameraMode(
          modeTransitionRef.current,
          mode,
          ballCamera ? ballPose : carPose,
          dtSec,
          cameraSettings.transitionSpeed,
          ballCamera ? carPose : ballPose,
        )
        const { displayed, offset } = modeTransitionRef.current
        if (ballCamera || offset) {
          lookX = Math.sin(displayed.yaw)
          lookZ = Math.cos(displayed.yaw)
          camX = target.x - lookX * displayed.distance
          camY = Math.max(target.y + displayed.height, 10 * UU_TO_SCENE)
          camZ = target.z - lookZ * displayed.distance
          cameraPitch = displayed.pitch
          horizontalFov = displayed.horizontalFov
        }
      }
    } else {
      empiricalTrackingRef.current = null
      ballCameraContextRef.current = null
      modeTransitionRef.current = null
    }

    if (cameraSettings.cameraShake) {
      shakeClockRef.current += dtSec
      const shakeAmplitude = Math.min(speed / (2200 * UU_TO_SCENE), 1) * SHAKE_MAX_AMPLITUDE_SCENE
      const t = shakeClockRef.current * SHAKE_FREQUENCY_HZ * Math.PI * 2
      camX += Math.sin(t) * shakeAmplitude
      camY += Math.sin(t * 1.3 + 1.7) * shakeAmplitude * 0.6
      camZ += Math.cos(t * 0.9) * shakeAmplitude
    }

    // Apply the same floor/pitch safety to Car Cam, Ball Cam, rear view and
    // transitions, including camera shake. No arena floor in custom courses.
    if (ball) {
      camY = target.y + arenaCameraHeight(target.y, camY - target.y, UU_TO_SCENE)
      cameraPitch = arenaCameraPitch(cameraPitch)
    }

    // lookAt + a local-X rotateX for `angle`: both operate purely on the
    // camera's own orientation (never the vehicle's), and rotateX about the
    // camera's own forward-right axis after lookAt cannot introduce roll
    // (camera.up stays world-up going into lookAt every frame).
    camera.position.set(camX, camY, camZ)
    camera.up.set(0, 1, 0)

    const lookDirection = new Vector3(
      Math.cos(cameraPitch) * lookX,
      Math.sin(cameraPitch),
      Math.cos(cameraPitch) * lookZ,
    )

    camera.lookAt(camera.position.clone().add(lookDirection))

    if (camera instanceof ThreePerspectiveCamera) {
      // Three.js expects vertical FOV. Keep it independent of viewport width;
      // R3F updates camera.aspect on resize, cropping/expanding the sides.
      const verticalFov = horizontalToVerticalFov(horizontalFov, CAMERA_REFERENCE_ASPECT)
      if (camera.fov !== verticalFov) {
        camera.fov = verticalFov
        camera.updateProjectionMatrix()
      }
    }
    if (cameraTelemetry.running) {
      camera.updateMatrixWorld(true)
      cameraTelemetry.capture({
        dtSec,
        rawDtSec: delta,
        mode: snapshot.buttons.rearView ? 'rear' : ballCamera ? 'ball' : 'car',
        car: positionTuple,
        velocity: velocityTuple,
        ball: ball?.position.toArray() ?? null,
        settings: { ...cameraSettings },
        input: recordedInput,
        tracking: empiricalTrackingRef.current && { ...empiricalTrackingRef.current },
        solverPose: recordedPose,
        displayedPose: modeTransitionRef.current
          ? { ...modeTransitionRef.current.displayed }
          : null,
        camera: camera.position.toArray(),
        quaternion: camera.quaternion.toArray(),
        verticalFov: camera instanceof ThreePerspectiveCamera ? camera.fov : null,
        aspect: camera instanceof ThreePerspectiveCamera ? camera.aspect : null,
        projectionMatrix: camera.projectionMatrix.toArray(),
        viewMatrix: camera.matrixWorldInverse.toArray(),
        lab: {
          uuToScene: UU_TO_SCENE,
          carQuaternion: [...orientationSource.quaternion],
          ballQuaternion: ball?.quaternion.toArray() ?? null,
          carPose: recordedCarPose ?? {
            yaw: normalizeAngle(yaw - effectiveAzimuth),
            pitch: effectivePitch - elevation,
            distance: effectiveDistance * horizontalScale,
            height: effectiveHeight + verticalOffset,
            horizontalFov: effectiveFov,
          },
          ballPose: recordedPose,
          carTracking: {
            desiredYaw,
            yaw,
            trackingRate,
            grounded,
            speed,
            targetDistanceOffset,
            speedDistanceOffset: speedDistanceOffsetRef.current,
            effectiveAzimuth,
            elevation,
            swivel: { ...swivelRef.current },
            disableSpeedDistance,
            empiricalCar,
            empiricalDynamics: carDynamicsRef.current && { ...carDynamicsRef.current },
          },
          transition: modeTransitionRef.current
            ? {
                ...modeTransitionRef.current,
                displayed: { ...modeTransitionRef.current.displayed },
                offset: modeTransitionRef.current.offset && { ...modeTransitionRef.current.offset },
              }
            : null,
          state: {
            ballCamera,
            grounded: telemetry?.isOnGround ?? null,
            isSupersonic: telemetry?.isSupersonic ?? null,
            isBoosting: telemetry?.isBoosting ?? null,
            isFlipping: telemetry?.isFlipping ?? null,
            hasJumped: telemetry?.hasJumped ?? null,
            hasDoubleJumped: telemetry?.hasDoubleJumped ?? null,
            respawnId: telemetry?.respawnId ?? null,
            physicsReady: telemetry?.physicsReady ?? null,
          },
          controls: {
            stick: { ...snapshot.stick },
            cameraStick: { ...snapshot.cameraStick },
            buttons: { ...snapshot.buttons },
            throttle: telemetry?.throttle ?? null,
            steering: telemetry?.steering ?? null,
          },
          viewport: {
            width: state.size.width,
            height: state.size.height,
            dpr: state.gl.getPixelRatio(),
          },
        },
      })
    }
  }, FRAME_PRIORITIES.CAMERA)

  return null
}
