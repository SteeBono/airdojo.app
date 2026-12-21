import { hasNeutralControls, type PredictionSchedule } from './predictionSchedule'
import { usePrediction, updatePath, makePathBuffers } from './usePrediction'
import { useSettingsStore } from '@/state/settingsStore'
import { predictionPoints } from '@/physics/predictionSampling'
import { getBenchmarkProbe } from '@/diagnostics/benchmarkProbe'
import { useCallback, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { DynamicDrawUsage, type BufferAttribute, type BufferGeometry } from 'three'
import { TELEMETRY_FLOATS_PER_CAR } from '@/physics/telemetry'
import {
  VehiclePrediction,
  VEHICLE_PREDICTION_INTERVAL_MS,
  type VehiclePredictionMode,
  type VehiclePredictionPath,
} from '@/physics/vehiclePrediction'
import type { PhysicsWorldHandle } from '@/vehicle/PhysicsWorld'
import type { PhysicsVehicleController } from '@/vehicle/PhysicsVehicleController'
import { FRAME_PRIORITIES } from '../framePriorities'

interface Props {
  schedule: PredictionSchedule
  world: PhysicsWorldHandle
  controllerRef: RefObject<PhysicsVehicleController | null>
  mode: Exclude<VehiclePredictionMode, 'off'>
  running: boolean
  infiniteBoost: boolean
  dodgeDeadzone: number
  onUnavailable: () => void
  onFidelityChange: (fullState: boolean) => void
}

export function VehicleTrajectoryPrediction({
  schedule,
  world,
  controllerRef,
  mode,
  running,
  infiniteBoost,
  dodgeDeadzone,
  onUnavailable,
  onFidelityChange,
}: Props) {
  const { vehicleSeconds: seconds, opacity, size } = useSettingsStore((s) => s.trainingAssists)
  const points = predictionPoints(seconds)
  const ready = useCallback(
    (predictor: VehiclePrediction) => onFidelityChange(predictor.supportsFullState),
    [onFidelityChange],
  )
  const predictorRef = usePrediction('vehicle', VehiclePrediction.create, onUnavailable, ready)
  const passiveGeometry = useRef<BufferGeometry>(null)
  const passiveAttribute = useRef<BufferAttribute>(null)
  const currentGeometry = useRef<BufferGeometry>(null)
  const currentAttribute = useRef<BufferAttribute>(null)
  const last = useRef({ time: -Infinity, respawnId: -1 })
  const buffers = useMemo(
    () => ({
      snapshot: new Float32Array(TELEMETRY_FLOATS_PER_CAR),
      passive: makePathBuffers(points),
      current: makePathBuffers(points),
    }),
    [points],
  )
  const showPassive = mode !== 'current'
  const showCurrent = mode !== 'passive'

  useFrame(({ clock, gl }, delta) => {
    const predictor = predictorRef.current
    const controller = controllerRef.current
    const carId = controller?.getCarId()
    const engine = world.getEngine()
    const hide = () => {
      passiveGeometry.current?.setDrawRange(0, 0)
      currentGeometry.current?.setDrawRange(0, 0)
    }
    if (
      !predictor ||
      !running ||
      !world.isReady ||
      !controller?.isRegisteredWith(world) ||
      carId == null ||
      !engine ||
      gl.getContext().isContextLost()
    ) {
      hide()
      last.current.time = -Infinity
      return
    }

    const now = clock.elapsedTime * 1000
    const respawnId = controller.respawnId
    if (
      !schedule.claim(
        'car',
        now,
        delta,
        last.current.time,
        VEHICLE_PREDICTION_INTERVAL_MS,
        respawnId !== last.current.respawnId,
      )
    )
      return

    if (!engine.copyCarSnapshot?.(carId, buffers.snapshot)) {
      hide()
      return
    }
    const controls = controller.getPredictionControls()
    const profile = getBenchmarkProbe()?.onPredictionCpu
    const started = profile ? performance.now() : 0
    try {
      const options = {
        seconds,
        infiniteBoost,
        dodgeDeadzone,
        copyFullState: engine.copyCarStateTo
          ? (target: Parameters<NonNullable<typeof engine.copyCarStateTo>>[1], id: number) =>
              engine.copyCarStateTo!(carId, target, id)
          : undefined,
      }
      const predict = (
        path: VehiclePredictionPath,
        geometry: BufferGeometry | null,
        attribute: BufferAttribute | null,
      ) => {
        if (!geometry || !attribute) return
        predictor.predict(path, buffers.snapshot, controls, options, buffers[path].native)
        geometry.setDrawRange(0, updatePath(buffers[path]))
        attribute.needsUpdate = true
      }
      if (showPassive) predict('passive', passiveGeometry.current, passiveAttribute.current)
      if (showCurrent) {
        const passive = passiveGeometry.current
        const current = currentGeometry.current
        const attribute = currentAttribute.current
        if (
          showPassive &&
          passive &&
          passiveAttribute.current &&
          current &&
          attribute &&
          hasNeutralControls(controls)
        ) {
          // Reuse the projected positions. Keep both materials and the stationary draw range.
          buffers.current.scene.set(buffers.passive.scene)
          current.setDrawRange(0, passive.drawRange.count)
          attribute.needsUpdate = true
        } else predict('current', current, attribute)
      }
      profile?.('vehicle', performance.now() - started)
      last.current.time = now
      last.current.respawnId = respawnId
    } catch (error) {
      hide()
      console.warn('Vehicle prediction stopped', error)
      onUnavailable()
    }
  }, FRAME_PRIORITIES.CAR_PREDICTIONS)

  // R3F owns all GPU objects and releases them on switch-off/unmount.
  return (
    <>
      {showPassive && (
        <points name="vehicle-trajectory-passive" frustumCulled={false} renderOrder={4}>
          <bufferGeometry key={points} ref={passiveGeometry}>
            <bufferAttribute
              ref={passiveAttribute}
              attach="attributes-position"
              args={[buffers.passive.scene, 3]}
              usage={DynamicDrawUsage}
            />
          </bufferGeometry>
          <pointsMaterial
            color="#e2e8f0"
            size={3 * size}
            sizeAttenuation={false}
            transparent
            opacity={0.85 * opacity}
            depthWrite={false}
            toneMapped={false}
          />
        </points>
      )}
      {showCurrent && (
        <points name="vehicle-trajectory-current" frustumCulled={false} renderOrder={5}>
          <bufferGeometry key={points} ref={currentGeometry}>
            <bufferAttribute
              ref={currentAttribute}
              attach="attributes-position"
              args={[buffers.current.scene, 3]}
              usage={DynamicDrawUsage}
            />
          </bufferGeometry>
          <pointsMaterial
            color="#38d9ff"
            size={4 * size}
            sizeAttenuation={false}
            transparent
            opacity={0.95 * opacity}
            depthWrite={false}
            toneMapped={false}
          />
        </points>
      )}
    </>
  )
}
