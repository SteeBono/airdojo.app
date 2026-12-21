import { type PredictionSchedule } from './predictionSchedule'
import { usePrediction, updatePath, makePathBuffers } from './usePrediction'
import { useSettingsStore } from '@/state/settingsStore'
import { predictionPoints } from '@/physics/predictionSampling'
import { getBenchmarkProbe } from '@/diagnostics/benchmarkProbe'
import { useCallback, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  DoubleSide,
  type MeshBasicMaterial,
  DynamicDrawUsage,
  type BufferAttribute,
  type BufferGeometry,
  type Mesh,
} from 'three'
import { formatShotForecast } from '@/physics/shotPrediction'
import { BALL_TELEMETRY_FLOATS } from '@/physics/ballTelemetry'
import { TELEMETRY_FLOATS_PER_CAR } from '@/physics/telemetry'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { InterceptionPrediction, INTERCEPTION_INTERVAL_MS } from '@/physics/interceptionPrediction'
import type { PhysicsWorldHandle } from '@/vehicle/PhysicsWorld'
import type { PhysicsVehicleController } from '@/vehicle/PhysicsVehicleController'
import type { BallRuntime } from '@/vehicle/ballRuntime'
import { FRAME_PRIORITIES } from '../framePriorities'

interface Props {
  schedule: PredictionSchedule
  world: PhysicsWorldHandle
  controllerRef: RefObject<PhysicsVehicleController | null>
  ballRuntimeRef: RefObject<BallRuntime>
  running: boolean
  infiniteBoost: boolean
  dodgeDeadzone: number
  onUnavailable: () => void
  showInterception: boolean
  showShot: boolean
  onShotStatus: (status: string) => void
  onStatus: (status: string) => void
  onFidelityChange: (accurate: boolean) => void
}

export function InterceptionTrajectoryPrediction({
  schedule,
  world,
  controllerRef,
  ballRuntimeRef,
  running,
  infiniteBoost,
  dodgeDeadzone,
  onUnavailable,
  showInterception,
  showShot,
  onShotStatus,
  onStatus,
  onFidelityChange,
}: Props) {
  const { vehicleSeconds: seconds, opacity, size } = useSettingsStore((s) => s.trainingAssists)
  const points = predictionPoints(seconds)
  const ready = useCallback(
    (predictor: InterceptionPrediction) =>
      onFidelityChange(predictor.fullState && predictor.gentleContacts),
    [onFidelityChange],
  )
  const predictorRef = usePrediction('coupled', InterceptionPrediction.create, onUnavailable, ready)
  const geometryRef = useRef<BufferGeometry>(null)
  const attributeRef = useRef<BufferAttribute>(null)
  const markerRef = useRef<Mesh>(null)
  const goalRef = useRef<Mesh<BufferGeometry, MeshBasicMaterial>>(null)
  const last = useRef({ time: -Infinity, carReset: -1, ballReset: -1, status: '', shot: '' })
  const buffers = useMemo(
    () => ({
      car: new Float32Array(TELEMETRY_FLOATS_PER_CAR),
      ball: new Float32Array(BALL_TELEMETRY_FLOATS),
      ...makePathBuffers(points),
    }),
    [points],
  )

  useFrame(({ clock, gl }, delta) => {
    const predictor = predictorRef.current
    const controller = controllerRef.current
    const engine = world.getEngine()
    const car = controller?.getCarId()
    const geometry = geometryRef.current
    const attribute = attributeRef.current
    const marker = markerRef.current
    const goalMarker = goalRef.current
    if (!geometry || !attribute || !marker || !goalMarker) return
    const reportShot = (status: string) => {
      if (last.current.shot !== status) {
        last.current.shot = status
        onShotStatus(status)
      }
    }
    const report = (status: string) => {
      if (last.current.status !== status) {
        last.current.status = status
        onStatus(status)
      }
    }
    const hideContact = () => {
      geometry.setDrawRange(0, 0)
      marker.visible = false
    }
    const hide = () => {
      hideContact()
      goalMarker.visible = false
      reportShot('')
    }
    if (
      !predictor ||
      !running ||
      !world.isReady ||
      !controller?.isRegisteredWith(world) ||
      car == null ||
      !engine ||
      gl.getContext().isContextLost()
    ) {
      hide()
      report('')
      last.current.time = -Infinity
      return
    }
    const now = clock.elapsedTime * 1000
    const carReset = controller.respawnId
    const ballReset = ballRuntimeRef.current.respawnId
    if (
      !schedule.claim(
        'car',
        now,
        delta,
        last.current.time,
        INTERCEPTION_INTERVAL_MS,
        carReset !== last.current.carReset || ballReset !== last.current.ballReset,
      )
    )
      return

    if (!engine.copyCarSnapshot?.(car, buffers.car) || !engine.copyBallSnapshot?.(buffers.ball)) {
      hide()
      report('')
      return
    }
    const profile = getBenchmarkProbe()?.onPredictionCpu
    const started = profile ? performance.now() : 0
    try {
      const result = predictor.predict(
        buffers.car,
        buffers.ball,
        controller.getPredictionControls(),
        {
          seconds,
          predictShot: showShot,
          infiniteBoost,
          dodgeDeadzone,
          copyFullState: engine.copyCarStateTo
            ? (target, id) => engine.copyCarStateTo!(car, target, id)
            : undefined,
        },
        buffers.native,
      )
      const goal = result.shot?.goal
      goalMarker.visible = Boolean(goal)
      if (goal) {
        const [x, y, z] = goal.point
        goalMarker.position.set(x * UU_TO_SCENE, z * UU_TO_SCENE, -y * UU_TO_SCENE)
        goalMarker.material.color.set(goal.outcome === 'Goal' ? '#ffd447' : '#ff526e')
      }
      reportShot(result.shot ? formatShotForecast(result.shot, seconds) : '')
      if (!showInterception) {
        hideContact()
        report('')
      } else if (result.contact && result.contactSeconds !== null) {
        const [x, y, z] = result.contact.point
        marker.position.set(x * UU_TO_SCENE, z * UU_TO_SCENE, -y * UU_TO_SCENE)
        marker.visible = true
        updatePath(buffers, result.firstPostContactSample)
        geometry.setDrawRange(result.firstPostContactSample, points - result.firstPostContactSample)
        attribute.needsUpdate = true
        const speed = Math.max(0, result.contact.approachSpeedUU) * 0.036
        report(
          `Contact in ${result.contactSeconds.toFixed(1)} s · approach ${Math.round(speed)} km/h`,
        )
      } else {
        hideContact()
        report(`No contact within ${seconds} s · min. gap ~${Math.round(result.closestGapUU)} uu`)
      }
      profile?.('coupled', performance.now() - started)
      last.current.time = now
      last.current.carReset = carReset
      last.current.ballReset = ballReset
    } catch (error) {
      hide()
      report('')
      console.warn('Interception prediction stopped', error)
      onUnavailable()
    }
  }, FRAME_PRIORITIES.CAR_PREDICTIONS)

  return (
    <>
      <mesh scale={size} ref={goalRef} name="predicted-goal-entry" visible={false} renderOrder={7}>
        <ringGeometry args={[1.65, 2, 48]} />
        <meshBasicMaterial
          transparent
          opacity={opacity}
          side={DoubleSide}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <mesh
        scale={size}
        ref={markerRef}
        name="interception-contact"
        visible={false}
        renderOrder={6}
      >
        <sphereGeometry args={[0.26, 12, 8]} />
        <meshBasicMaterial
          transparent
          opacity={opacity}
          color="#52ff9e"
          wireframe
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
      <points name="interception-post-contact" frustumCulled={false} renderOrder={6}>
        <bufferGeometry key={points} ref={geometryRef}>
          <bufferAttribute
            ref={attributeRef}
            attach="attributes-position"
            args={[buffers.scene, 3]}
            usage={DynamicDrawUsage}
          />
        </bufferGeometry>
        <pointsMaterial
          color="#52ff9e"
          size={5 * size}
          sizeAttenuation={false}
          transparent
          opacity={0.95 * opacity}
          depthWrite={false}
          toneMapped={false}
        />
      </points>
    </>
  )
}
