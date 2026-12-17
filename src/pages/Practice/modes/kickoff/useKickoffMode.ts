import { useLazyRef } from '../../shared/useLazyRef'
import { useCallback, useState } from 'react'
import { KickoffTracker, KICKOFF_TICK_RATE, type KickoffOutcome } from '@/physics/kickoffExercise'
import type { KickoffSpawnId } from '@/physics/kickoffSpawns'
import { UU_TO_SCENE } from '@/physics/coordinates'
import type { BallTelemetry, CarControlsInput, CarTelemetry } from '@/physics/engine'
import type { Vector3Tuple } from '@/engine/types'

const toUU = (v: Vector3Tuple): Vector3Tuple => [
  v[0] / UU_TO_SCENE,
  v[1] / UU_TO_SCENE,
  v[2] / UU_TO_SCENE,
]
export type KickoffTechnique = 'speed-flip' | 'front-flip'
type KickoffBests = Record<KickoffTechnique, number | null>
const EMPTY_BESTS: KickoffBests = { 'speed-flip': null, 'front-flip': null }
export function useKickoffMode() {
  const trackerRef = useLazyRef(() => new KickoffTracker())
  const [boostPadStatus, setBoostPadStatus] = useState<'loading' | 'ready' | 'unsupported'>(
    'loading',
  )
  const [resetKey, setResetKey] = useState(0)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [outcome, setOutcome] = useState<KickoffOutcome | null>(null)
  const [technique, setTechnique] = useState<KickoffTechnique>('speed-flip')
  const [spawnId, setSpawnId] = useState<KickoffSpawnId>('diagonal-left')
  const [bestsBySpawn, setBestsBySpawn] = useState<Partial<Record<KickoffSpawnId, KickoffBests>>>(
    {},
  )
  const bests = bestsBySpawn[spawnId] ?? EMPTY_BESTS
  const [attempts, setAttempts] = useState(0)
  const handleReset = useCallback(() => {
    trackerRef.current = new KickoffTracker()
    setElapsedSec(0)
    setOutcome(null)
    setResetKey((v) => v + 1)
  }, [trackerRef])
  const handleSpawnChange = useCallback(
    (next: KickoffSpawnId) => {
      if (next === spawnId) return
      handleReset()
      setSpawnId(next)
    },
    [spawnId, handleReset],
  )
  const handleTechniqueChange = useCallback(
    (next: KickoffTechnique) => {
      if (next === technique) return
      handleReset()
      setTechnique(next)
    },
    [technique, handleReset],
  )
  const handlePhysicsTick = useCallback(
    (car: CarTelemetry, controls: CarControlsInput, ball: BallTelemetry, radius: number) => {
      const current = trackerRef.current
      if (current.outcome) return
      const result = current.advance({
        carPosition: toUU(car.position),
        carVelocity: toUU(car.linearVelocity),
        ballPosition: toUU(ball.position),
        ballVelocity: toUU(ball.linearVelocity),
        ballRadius: radius / UU_TO_SCENE,
        throttle: controls.throttle,
        boostPressed: controls.boost,
        jump: controls.jump,
        boostRemaining: car.boost,
      })
      if (current.elapsedTicks > 0 && current.elapsedTicks % 12 === 0)
        setElapsedSec(current.elapsedTicks / KICKOFF_TICK_RATE)
      if (result) {
        setElapsedSec(result.elapsedSec)
        setOutcome(result)
        setAttempts((v) => v + 1)
        if (result.reason === 'touch-estimated')
          setBestsBySpawn((v) => {
            const existing = v[spawnId] ?? EMPTY_BESTS
            const previous = existing[technique]
            return {
              ...v,
              [spawnId]: {
                ...existing,
                [technique]:
                  previous === null ? result.elapsedSec : Math.min(previous, result.elapsedSec),
              },
            }
          })
      }
    },
    [technique, spawnId, trackerRef],
  )
  return {
    resetKey,
    elapsedSec,
    outcome,
    technique,
    bests,
    attempts,
    spawnId,
    handleSpawnChange,
    boostPadStatus,
    setBoostPadStatus,
    handleReset,
    handleTechniqueChange,
    handlePhysicsTick,
  }
}
export type KickoffModeState = ReturnType<typeof useKickoffMode>
