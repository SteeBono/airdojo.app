import { registerBenchmarkWasm } from '@/diagnostics/benchmarkProbe'
// Feature-detect optional bridge methods; keep the WASM and TypeScript interfaces in sync.

/** The subset of the Embind-bound `PhysicsWorld` C++ class this app actually uses (see scripts/physics/bridge/bridge.cpp). */
export interface EmbindPhysicsWorld {
  spawnCarOctane(): number
  /** Optional dedicated single-car prediction slot; never use for live gameplay. */
  spawnPredictionCar?(): number

  removeCar?(carId: number): boolean

  getCarSlotCount?(): number

  getActiveCarCount?(): number

  /** Optional full-state seed from another world in the same WASM module. */
  copyCarStateFrom?(source: EmbindPhysicsWorld, sourceId: number, destinationId: number): boolean
  setCarControls(
    carId: number,
    throttle: number,
    steer: number,
    pitch: number,
    yaw: number,
    roll: number,
    jump: boolean,
    boost: boolean,
    handbrake: boolean,
  ): void
  setCarState(
    carId: number,
    posX: number,
    posY: number,
    posZ: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number,
    rightX: number,
    rightY: number,
    rightZ: number,
    upX: number,
    upY: number,
    upZ: number,
    velX: number,
    velY: number,
    velZ: number,
    angVelX: number,
    angVelY: number,
    angVelZ: number,
    boost: number,
  ): void
  // Optional until the native bridge has been rebuilt.
  addBoostPad?(x: number, y: number, z: number, isBig: boolean): number
  getBoostPadCount?(): number
  isBoostPadActive?(id: number): boolean
  getBoostPadCooldown?(id: number): number
  getBoostPadActiveMask?(firstId: number): number
  resetBoostPads?(): void
  setBoostPadsSuspended?(suspended: boolean): void
  step(ticks: number): void
  getTelemetryPtr(): number
  getTelemetryFloatsPerCar(): number

  setCarDodgeDeadzone?(carId: number, value: number): void
  /** Enables unlimited boost without modifying the vehicle's rigid-body state. */
  setInfiniteBoost(enabled: boolean): void

  getScratchPtr(): number
  /** May reallocate the scratch buffer — always re-read getScratchPtr() after calling this, never cache it across a call. */
  ensureScratchFloats(count: number): void
  addShapeBox(halfX: number, halfY: number, halfZ: number): number
  /**
   * Reads vertFloatCount floats (vertex positions, LOCAL space) then triIndexCount floats (triangle
   * indices) from scratch[0..]. posX..upZ bakes the world transform directly into the resulting
   * vertices — mandatory for mesh shapes specifically (see scripts/physics/common/
   * PhysicsWorldSetup.h's `MakeTriangleMeshShape` comment: a real, empirically-confirmed RocketSim
   * broadphase bug, not a style choice). The returned shapeId must be placed via `addStaticBody`/
   * `addKinematicBody` at the IDENTITY transform (posX=posY=posZ=0, fwd=(1,0,0), right=(0,1,0),
   * up=(0,0,1)) — passing a real transform there would place the geometry twice over.
   */
  /** Optional experimental native API; scoped to subsequent triangle mesh creation. */
  setTriangleMeshInternalEdges?(enabled: boolean): void
  addShapeTriangleMesh(
    vertFloatCount: number,
    triIndexCount: number,
    posX: number,
    posY: number,
    posZ: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number,
    rightX: number,
    rightY: number,
    rightZ: number,
    upX: number,
    upY: number,
    upZ: number,
  ): number
  /** Reads pointFloatCount floats (xyz triples) from scratch[0..]. */
  addShapeConvexHull(pointFloatCount: number): number
  /** Reads childCount*13 floats from scratch[0..]: per child, [shapeId, pos xyz, forward xyz, right xyz, up xyz]. */
  addCompoundShape(childCount: number): number
  addStaticBody(
    shapeId: number,
    posX: number,
    posY: number,
    posZ: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number,
    rightX: number,
    rightY: number,
    rightZ: number,
    upX: number,
    upY: number,
    upZ: number,
    friction: number,
    restitution: number,
  ): number
  addKinematicBody(
    shapeId: number,
    posX: number,
    posY: number,
    posZ: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number,
    rightX: number,
    rightY: number,
    rightZ: number,
    upX: number,
    upY: number,
    upZ: number,
    friction: number,
    restitution: number,
  ): number
  setKinematicTransform(
    bodyId: number,
    posX: number,
    posY: number,
    posZ: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number,
    rightX: number,
    rightY: number,
    rightZ: number,
    upX: number,
    upY: number,
    upZ: number,
  ): void

  /**
   * Toggles ball participation. Disabling fully removes the ball's rigid body from the live
   * Bullet world (not a collision-filter flag) — see `Arena::SetBallEnabled`'s native implementation
   * comment for why a flag alone does not satisfy "a disabled ball must not influence vehicles under
   * any circumstances." Idempotent: calling with the current value is a documented no-op.
   * Re-enabling always resets the ball to its native default rest state first.
   */
  setBallEnabled?(enabled: boolean): void
  isBallEnabled?(): boolean
  /** Pointer (byte offset into `module.HEAPF32`) to the fixed 18-float ball telemetry buffer —
   *  see `readBallTelemetry` in `ballTelemetry.ts` for the exact layout. Unconditionally all-zero
   *  whenever `isBallEnabled()` is false. */
  getBallTelemetryPtr?(): number
  getBallTelemetryFloatCount?(): number
  setBallImpactCapture?(enabled: boolean): void
  /** Opt-in prediction-only capture of gentle chassis contacts. */
  setBallContactCapture?(enabled: boolean): void
  getBallImpactPtr?(): number
  getBallImpactCount?(): number
  getBallImpactStride?(): number
  getBallImpactDropped?(): number
  setCarSurfaceImpactCapture?(enabled: boolean): void
  getCarSurfaceImpactPtr?(): number
  getCarSurfaceImpactCount?(): number
  getCarSurfaceImpactStride?(): number
  getCarSurfaceImpactDropped?(): number
  /**
   * Overwrites the ball's position/orientation/velocity/angular-velocity directly. Explicit no-op
   * while the ball is disabled (see `setBallEnabled`'s doc comment — a state set while disabled
   * would only be discarded by the next enable anyway) — call this AFTER `setBallEnabled(true)` if
   * a specific state is needed immediately upon activation. Immediately reflected in the ball
   * telemetry buffer; no extra `step()` is required to observe the write.
   */
  setBallState?(
    posX: number,
    posY: number,
    posZ: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number,
    rightX: number,
    rightY: number,
    rightZ: number,
    upX: number,
    upY: number,
    upZ: number,
    velX: number,
    velY: number,
    velZ: number,
    angVelX: number,
    angVelY: number,
    angVelZ: number,
  ): void
  /** Resets the ball to RocketSim's native default rest state. Same explicit-no-op-while-disabled
   *  rule as `setBallState`. */
  resetBall?(): void
  /** Native physical radius (uu) — valid regardless of enabled state (a configured constant, not
   *  live telemetry), so a caller can size a ball model correctly before ever enabling it. */
  getBallRadius?(): number

  delete(): void
}

/** The subset of the Emscripten module object this app actually uses. */
export interface EmbindModule {
  HEAPF32: Float32Array

  PhysicsWorld: {
    new (tickRate: number): EmbindPhysicsWorld
    new (
      tickRate: number,
      useCustomBroadphase: boolean,
      minX: number,
      minY: number,
      minZ: number,
      maxX: number,
      maxY: number,
      maxZ: number,
      includeDefaultWalls: boolean,
      wallExtentX: number,
      wallHeight: number,
    ): EmbindPhysicsWorld
  }
}

let modulePromise: Promise<EmbindModule> | null = null

function loadModule(): Promise<EmbindModule> {
  if (!modulePromise) {
    const glueModulePath = './wasm/rocketSim.mjs'
    modulePromise = (
      import(/* @vite-ignore */ glueModulePath) as Promise<{ default: () => Promise<EmbindModule> }>
    )
      .then((mod) => mod.default())
      .then((module) => {
        registerBenchmarkWasm(() => module.HEAPF32.buffer.byteLength)
        return module
      })
      .catch((error: unknown) => {
        // A rejected initialization must not poison all subsequent world requests in this page.
        modulePromise = null
        throw error
      })
  }
  return modulePromise
}

/** Compile and initialize the shared module without allocating a physics world. */
export async function preloadRocketSim(): Promise<void> {
  await loadModule()
}

export interface RocketSimWorldHandle {
  module: EmbindModule
  world: EmbindPhysicsWorld
}

/**
 * Extended Native Arena Support: opt-in world-size override, consulted only when passed (see
 * `src/maps/types.ts`'s `WorldBoundsSettings` for the map-authoring-time equivalent this mirrors).
 * `min`/`max` are RocketSim uu.
 */
export interface PhysicsWorldBounds {
  useCustomBroadphase: boolean
  min: readonly [x: number, y: number, z: number]
  max: readonly [x: number, y: number, z: number]
  includeDefaultWalls: boolean
  wallExtentX: number
  wallHeight: number
}

/**
 * Loads the WASM module (once, cached) and constructs one `PhysicsWorld`. Omitting `worldBounds`
 * calls the 1-arg constructor overload (today's exact default behavior, works against any WASM
 * build); passing it calls the 11-arg large-world overload, which only exists on a WASM binary
 * rebuilt after Extended Native Arena Support's bridge.cpp change — see `engine.ts`'s
 * `createPhysicsEngine()` for the feature-detection guard around that.
 */
export async function createPhysicsWorld(
  tickRate: number,
  worldBounds?: PhysicsWorldBounds,
): Promise<RocketSimWorldHandle> {
  return createPhysicsWorldInModule(await loadModule(), tickRate, worldBounds)
}

/** Synchronous allocation in an already-loaded module, also used to bound prediction car slots. */
export function createPhysicsWorldInModule(
  module: EmbindModule,
  tickRate: number,
  worldBounds?: PhysicsWorldBounds,
): RocketSimWorldHandle {
  let world: EmbindPhysicsWorld
  if (worldBounds) {
    try {
      world = new module.PhysicsWorld(
        tickRate,
        worldBounds.useCustomBroadphase,
        worldBounds.min[0],
        worldBounds.min[1],
        worldBounds.min[2],
        worldBounds.max[0],
        worldBounds.max[1],
        worldBounds.max[2],
        worldBounds.includeDefaultWalls,
        worldBounds.wallExtentX,
        worldBounds.wallHeight,
      )
    } catch (error: unknown) {
      // A native failure (allocation, invalid bounds, etc.) is not an unsupported overload.
      if (
        !(error instanceof Error) ||
        error.name !== 'BindingError' ||
        !error.message.includes(
          'Tried to invoke ctor of PhysicsWorld with invalid number of parameters',
        )
      ) {
        throw error
      }
      // The loaded WASM binary predates this constructor overload (not yet rebuilt via
      // scripts/physics/build-wasm.sh) — fall back to default bounds rather than crashing the
      // whole physics-driven page. The requested large-world bounds have no effect until rebuilt.
      console.warn(
        'createPhysicsWorld: large-world PhysicsWorld constructor overload unavailable — ' +
          'rebuild via scripts/physics/build-wasm.sh. Falling back to default world bounds.',
        error,
      )
      world = new module.PhysicsWorld(tickRate)
    }
  } else {
    world = new module.PhysicsWorld(tickRate)
  }
  return { module, world }
}
