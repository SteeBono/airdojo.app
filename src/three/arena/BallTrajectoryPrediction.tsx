import { type PredictionSchedule } from './predictionSchedule'
import { usePrediction, updatePath, makePathBuffers } from './usePrediction'
import { useSettingsStore } from '@/state/settingsStore'
import { predictionPoints } from '@/physics/predictionSampling'
import { getBenchmarkProbe } from '@/diagnostics/benchmarkProbe'
import { useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { DynamicDrawUsage, type BufferAttribute, type BufferGeometry } from 'three'
import { BALL_TELEMETRY_FLOATS } from '@/physics/ballTelemetry'
import { BallPrediction, BALL_PREDICTION_INTERVAL_MS } from '@/physics/ballPrediction'
import type { PhysicsWorldHandle } from '@/vehicle/PhysicsWorld'
import type { BallRuntime } from '@/vehicle/ballRuntime'
import { FRAME_PRIORITIES } from '../framePriorities'

interface Props {
  schedule: PredictionSchedule
  world: PhysicsWorldHandle
  runtimeRef: RefObject<BallRuntime>
  running: boolean
  onUnavailable: () => void
}

export function BallTrajectoryPrediction({
  schedule,
  world,
  runtimeRef,
  running,
  onUnavailable,
}: Props) {
  const { ballSeconds: seconds, opacity, size } = useSettingsStore((s) => s.trainingAssists)
  const points = predictionPoints(seconds)
  const predictorRef = usePrediction('ball', BallPrediction.create, onUnavailable)
  const geometryRef = useRef<BufferGeometry>(null)
  const attributeRef = useRef<BufferAttribute>(null)
  const last = useRef({ time: -Infinity, respawnId: -1 })
  const buffers = useMemo(
    () => ({
      snapshot: new Float32Array(BALL_TELEMETRY_FLOATS),
      ...makePathBuffers(points),
    }),
    [points],
  )

  useFrame(({ clock, gl }, delta) => {
    const predictor = predictorRef.current
    const geometry = geometryRef.current
    const attribute = attributeRef.current
    if (!geometry || !attribute) return
    if (!predictor || !running || !world.isReady || gl.getContext().isContextLost()) {
      geometry.setDrawRange(0, 0)
      last.current.time = -Infinity
      return
    }
    const now = clock.elapsedTime * 1000
    const respawnId = runtimeRef.current.respawnId
    if (
      !schedule.claim(
        'ball',
        now,
        delta,
        last.current.time,
        BALL_PREDICTION_INTERVAL_MS,
        respawnId !== last.current.respawnId,
      )
    )
      return

    const engine = world.getEngine()
    if (!engine?.copyBallSnapshot?.(buffers.snapshot)) {
      geometry.setDrawRange(0, 0)
      return
    }

    const profile = getBenchmarkProbe()?.onPredictionCpu
    const started = profile ? performance.now() : 0
    try {
      predictor.predict(buffers.snapshot, buffers.native, seconds)
      geometry.setDrawRange(0, updatePath(buffers))
      attribute.needsUpdate = true
      profile?.('ball', performance.now() - started)
      last.current.time = now
      last.current.respawnId = respawnId
    } catch (error) {
      geometry.setDrawRange(0, 0)
      console.warn('Ball prediction stopped', error)
      onUnavailable()
    }
  }, FRAME_PRIORITIES.EFFECTS)

  // Declarative R3F ownership disposes both GPU resources when the feature is switched off.
  return (
    <points name="ball-trajectory-prediction" frustumCulled={false} renderOrder={4}>
      <bufferGeometry key={points} ref={geometryRef}>
        <bufferAttribute
          ref={attributeRef}
          attach="attributes-position"
          args={[buffers.scene, 3]}
          usage={DynamicDrawUsage}
        />
      </bufferGeometry>
      <pointsMaterial
        color="#ffb43c"
        size={4 * size}
        sizeAttenuation={false}
        transparent
        opacity={0.9 * opacity}
        depthWrite={false}
        toneMapped={false}
      />
    </points>
  )
}
