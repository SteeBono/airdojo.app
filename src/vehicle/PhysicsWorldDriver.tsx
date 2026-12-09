// Mount exactly one driver per world. Only this driver advances the simulation.
import { useFrame } from '@react-three/fiber'
import { FRAME_PRIORITIES } from '@/three/framePriorities'
import type { PhysicsWorldHandle } from './PhysicsWorld'

export interface PhysicsWorldDriverProps {
  world: PhysicsWorldHandle
  /** Mirrors every current mode's "frozen while paused" convention — the ONE authoritative value that
   *  gates whether this world's arena advances at all this frame. */
  running: boolean
  simulationSpeed: number
  infiniteBoost: boolean

  interpolate?: boolean
  /** Dev/diagnostic use only (e.g. a debug HUD) — called every frame with this call's `tickFrame()`
   *  return value (ticks actually simulated, 0 or more). Production modes do not need this. */
  onTick?: (ticksSimulated: number) => void
}

export function PhysicsWorldDriver({
  world,
  running,
  simulationSpeed,
  infiniteBoost,
  interpolate = false,
  onTick,
}: PhysicsWorldDriverProps) {
  useFrame((state) => {
    const ticksSimulated = world.tickFrame(
      state.clock.elapsedTime * 1000,
      running,
      simulationSpeed,
      infiniteBoost,
      interpolate,
    )
    onTick?.(ticksSimulated)
  }, FRAME_PRIORITIES.PHYSICS)

  return null
}
