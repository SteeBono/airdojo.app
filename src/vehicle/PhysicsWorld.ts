import type { NativeCarSurfaceImpact } from '@/physics/carSurfaceImpactTelemetry'
import { useEffect, useReducer, useRef } from 'react'
import type { NativeMapDefinitionV1 } from '@/maps/types'
import type { AirDojoRigidBodyState } from '@/physics/coordinates'
import type { PhysicsEngine, PhysicsWorldBounds } from '@/physics/engine'
import {
  PhysicsWorldController,
  type BallFrameOptions,
  type WorldVehicleParticipant,
} from './PhysicsWorldController'

export interface WorldConfig {
  /** RocketSim's own supported range is [15, 120]. Changing this recreates the arena. */
  tickRate: number
  /** Changing this (by reference) recreates the arena — callers should keep a stable reference for an
   *  unchanged configuration (module-scope constant, or memoized), consistent with this codebase's
   *  existing convention for `SPATIAL_WORLD_BOUNDS`/`NATIVE_MAP_FIXTURE`-style stable objects. */
  bounds?: PhysicsWorldBounds
  /** Changing this (by reference) recreates the arena and re-registers new static geometry — Native
   *  Course's map-switch case. */
  nativeMap?: NativeMapDefinitionV1
  arenaGeometry?: boolean

  ballEnabled?: boolean
}

export interface PhysicsWorldHandle {
  readonly isReady: boolean
  readonly generation: number
  /** How many native RocketSim cars currently exist in this arena's current generation — see
   *  `PhysicsWorldController`'s own doc comment. */
  readonly nativeCarCount: number
  getEngine(): PhysicsEngine | null
  advance(
    clockElapsedMs: number,
    running: boolean,
    onTick: () => void,
    simulationSpeed?: number,
  ): number
  stepImmediate(ticks: number): void
  resetClock(clockElapsedMs: number): void
  /** Idempotent — returns `true` only on the false/unset -> true transition. The sole caller in
   *  production is `tickFrame()` itself, exactly once per frame — see its own doc comment for why this
   *  is what makes an infinite-boost transition refill every registered vehicle consistently. */
  setInfiniteBoost(enabled: boolean): boolean

  registerVehicle(participant: WorldVehicleParticipant): boolean
  unregisterVehicle(participant: WorldVehicleParticipant): void
  getRegisteredVehicles(): readonly WorldVehicleParticipant[]

  hasNativeCarForVehicleId(vehicleId: string): boolean
  recordNativeCarAllocation(
    vehicleId: string,
    carId: number,
    participant: WorldVehicleParticipant,
  ): void

  removeVehicle(vehicleId: string): boolean
  /** Dev diagnostic — see `VehicleRegistry.getOrphanedAllocations()`'s own doc comment. */
  getOrphanedVehicles(): readonly { vehicleId: string; carId: number }[]

  tickFrame(
    clockElapsedMs: number,
    running: boolean,
    simulationSpeed: number,
    infiniteBoost: boolean,
    interpolate?: boolean,
  ): number

  getAccumulatorSeconds(): number
  /** See `PhysicsWorldController.getInterpolationAlpha()`'s own doc comment. */
  getInterpolationAlpha(): number

  /** Whether the ball is enabled for the CURRENT world generation (set once at creation time —
   *  see `WorldConfig.ballEnabled`). */
  readonly isBallEnabled: boolean
  suspendBallUntilReset(): void
  /** Native physical radius, in scene units. 0 before ready / if unsupported. */
  getBallRadius(): number
  /** Registers (or clears, with `null`) the Group ref + `BallRuntime` this controller writes into
   *  every frame — see `PhysicsWorldController.setBallFrameOptions()`'s own doc comment. */
  setBallFrameOptions(options: BallFrameOptions | null): void
  setCarSurfaceImpactObserver?(observer: ((impacts: NativeCarSurfaceImpact[]) => void) | null): void
  /** Resets the ball to its native default rest state. No-op if the ball isn't enabled. */
  resetBall(): void
  /** Overwrites the ball's position/orientation/velocity/angular-velocity. No-op if the ball isn't
   *  enabled. Always goes through this method (never the engine directly) so render-interpolation
   *  history resets atomically with the teleport — see `PhysicsWorldController.setBallState()`. */
  setBallState(state: AirDojoRigidBodyState): void
}

export function usePhysicsWorld(config: WorldConfig): PhysicsWorldHandle {
  const [, forceRender] = useReducer((n: number) => n + 1, 0)
  const controllerRef = useRef<PhysicsWorldController | null>(null)
  if (controllerRef.current === null) {
    controllerRef.current = new PhysicsWorldController(() => forceRender())
  }
  const controller = controllerRef.current

  // Recreation-triggering config only — deliberately excludes `infiniteBoost`, so toggling it can
  // never cause this effect to re-run (`04` §1.5: "changing infinite boost must not recreate the
  // arena"). Depends on stable field values/references, not a freshly-constructed config object each
  // render, per the explicit instruction not to use unstable identity alone to trigger recreation.
  useEffect(() => {
    controller.recreate({
      tickRate: config.tickRate,
      bounds: config.bounds,
      nativeMap: config.nativeMap,
      arenaGeometry: config.arenaGeometry,
      ballEnabled: config.ballEnabled,
    })
    return () => controller.dispose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.tickRate, config.bounds, config.nativeMap, config.ballEnabled, config.arenaGeometry])

  // Async creation cannot throw into a React error boundary directly. Re-throw on render so
  // the existing Canvas/router recovery path can display the failure instead of an endless load.
  if (controller.initializationError) throw controller.initializationError
  return controller
}
