// Mount exactly one driver per world. Only this driver advances the simulation.
import { useRef } from 'react'
import { getBenchmarkProbe } from '@/diagnostics/benchmarkProbe'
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
  const contextWasLost = useRef(false)
  useFrame((state) => {
    const clockMs = state.clock.elapsedTime * 1000
    // Never advance exercise timers or score while the renderer is unavailable.
    if (state.gl.getContext().isContextLost()) {
      contextWasLost.current = true
      world.resetClock(clockMs)
      onTick?.(0)
      return
    }
    if (contextWasLost.current) {
      contextWasLost.current = false
      world.resetClock(clockMs)
    }
    const probe = getBenchmarkProbe()
    const sample = probe?.onPhysics
    const started = sample ? performance.now() : 0
    const profileCpu = Boolean(sample && probe?.profilePhysicsCpu)
    const ticksSimulated = world.tickFrame(
      clockMs,
      running,
      simulationSpeed,
      infiniteBoost,
      interpolate,
    )
    sample?.({
      timestamp: started,
      ticks: ticksSimulated,
      cpuMs: profileCpu ? performance.now() - started : null,
    })
    onTick?.(ticksSimulated)
  }, FRAME_PRIORITIES.PHYSICS)

  return null
}
