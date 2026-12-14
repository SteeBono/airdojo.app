// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin.
import { describe, expect, it } from 'vitest'
import { Group, Quaternion, Vector3 } from 'three'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { CarControlsInput, CarTelemetry } from '@/physics/engine'
import { PhysicsWorldController } from './PhysicsWorldController'
import {
  PhysicsVehicleController,
  type RespawnSpec,
  type VehicleFrameOptions,
} from './PhysicsVehicleController'
import { createVehicleRuntime } from './vehicleRuntime'

const TICK_RATE = 120
const TICK_TIME_MS = 1000 / TICK_RATE

function waitForReady(world: PhysicsWorldController): Promise<void> {
  return new Promise((resolve) => {
    const check = () => (world.isReady ? resolve() : setTimeout(check, 5))
    check()
  })
}

async function readyWorld(): Promise<PhysicsWorldController> {
  const world = new PhysicsWorldController()
  world.recreate({ tickRate: TICK_RATE })
  await waitForReady(world)
  return world
}

function controls(overrides: Partial<CarControlsInput> = {}): CarControlsInput {
  return {
    throttle: 0,
    steer: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    jump: false,
    boost: false,
    handbrake: false,
    ...overrides,
  }
}

function spawnAt(position: [number, number, number]): RespawnSpec {
  return {
    position,
    orientation: IDENTITY_ORIENTATION,
    boostAmount: 100,
  }
}

interface Rig {
  vehicle: PhysicsVehicleController
  group: Group
  controlsRef: { current: CarControlsInput }
}

async function registerRig(
  world: PhysicsWorldController,
  position: [number, number, number],
  vehicleId: string = 'vehicle',
  options: Partial<VehicleFrameOptions> = {},
): Promise<Rig> {
  const vehicle = new PhysicsVehicleController()
  vehicle.registerWithWorld(world, spawnAt(position), vehicleId)
  const group = new Group()
  const controlsRef = { current: controls() }
  vehicle.setFrameOptions({
    controls: controlsRef,
    runtime: createVehicleRuntime(),
    vehicleRef: { current: group },
    running: true,
    dodgeDeadzone: 0.5,
    respawnRequest: 0,
    respawnSpec: spawnAt(position),
    ...options,
  })
  return { vehicle, group, controlsRef }
}

describe('render interpolation — math', () => {
  it('position interpolates by LERP and orientation by SLERP between the last two consecutive ticks, at a precisely known alpha', async () => {
    const world = await readyWorld()
    const rig = await registerRig(world, [0, 50, 0])
    rig.controlsRef.current = controls({ pitch: 1 }) // induce real, continuous rotation
    world.tickFrame(0, true, 1, false, true) // bootstrap

    // Build up some angular velocity so consecutive ticks have a meaningfully different orientation —
    // a resting, control-free car wouldn't rotate at all, which would make SLERP indistinguishable from
    // just holding the same quaternion.
    for (let i = 1; i <= 20; i++) {
      world.tickFrame(i * TICK_TIME_MS, true, 1, false, true)
    }
    const engine = world.getEngine()!
    const carId = rig.vehicle.getCarId()!

    // One more frame producing exactly ONE tick — captures a fresh, well-defined (prev, curr) pair.
    world.tickFrame(21 * TICK_TIME_MS, true, 1, false, true)
    const prevTelemetry = engine.getCarTelemetry(carId) // about to become "previous" after the next tick

    world.tickFrame(22 * TICK_TIME_MS, true, 1, false, true) // exactly one more tick
    const currTelemetry = engine.getCarTelemetry(carId)

    // A render frame landing exactly halfway between two ticks — zero new ticks fire (accumulator was
    // ~0 after the previous call, now only half a tick's worth of time has passed).
    const ticksThisFrame = world.tickFrame(
      22 * TICK_TIME_MS + TICK_TIME_MS / 2,
      true,
      1,
      false,
      true,
    )
    expect(ticksThisFrame).toBe(0)

    const expectedPosition = new Vector3(...prevTelemetry.position).lerp(
      new Vector3(...currTelemetry.position),
      0.5,
    )
    const expectedQuaternion = new Quaternion().slerpQuaternions(
      new Quaternion(...prevTelemetry.orientation.quaternion),
      new Quaternion(...currTelemetry.orientation.quaternion),
      0.5,
    )

    expect(rig.group.position.x).toBeCloseTo(expectedPosition.x, 3)
    expect(rig.group.position.y).toBeCloseTo(expectedPosition.y, 3)
    expect(rig.group.position.z).toBeCloseTo(expectedPosition.z, 3)
    expect(rig.group.quaternion.x).toBeCloseTo(expectedQuaternion.x, 3)
    expect(rig.group.quaternion.y).toBeCloseTo(expectedQuaternion.y, 3)
    expect(rig.group.quaternion.z).toBeCloseTo(expectedQuaternion.z, 3)
    expect(rig.group.quaternion.w).toBeCloseTo(expectedQuaternion.w, 3)

    world.dispose()
  })

  it('at alpha≈0 (immediately after consuming a tick) the presentation is the PREVIOUS tick pose, not the just-computed current one — the ~1-tick latency is real and consistent', async () => {
    const world = await readyWorld()
    const rig = await registerRig(world, [0, 50, 0])
    world.tickFrame(0, true, 1, false, true)

    const spawnPosition = new Vector3(0, 50, 0)
    world.tickFrame(TICK_TIME_MS, true, 1, false, true) // exactly one tick consumed, ~0 leftover

    expect(rig.group.position.x).toBeCloseTo(spawnPosition.x, 2)
    expect(rig.group.position.y).toBeCloseTo(spawnPosition.y, 1)
    expect(rig.group.position.z).toBeCloseTo(spawnPosition.z, 2)

    world.dispose()
  })

  it('disabled interpolation (interpolate: false) presents the raw authoritative telemetry exactly, without interpolation', async () => {
    const world = await readyWorld()
    const rig = await registerRig(world, [0, 50, 0])
    world.tickFrame(0, true, 1, false, false)
    world.tickFrame(TICK_TIME_MS, true, 1, false, false)
    world.tickFrame(TICK_TIME_MS + TICK_TIME_MS / 2, true, 1, false, false)

    const engine = world.getEngine()!
    const telemetry = engine.getCarTelemetry(rig.vehicle.getCarId()!)
    expect(rig.group.position.x).toBeCloseTo(telemetry.position[0], 6)
    expect(rig.group.position.y).toBeCloseTo(telemetry.position[1], 6)
    expect(rig.group.position.z).toBeCloseTo(telemetry.position[2], 6)

    world.dispose()
  })
})

describe('render interpolation — tick/frame mismatches', () => {
  it('zero-tick frames keep alpha smoothly advancing between the SAME two tick poses (no change in history)', async () => {
    const world = await readyWorld()
    const rig = await registerRig(world, [0, 50, 0])
    world.tickFrame(0, true, 1, false, true)
    world.tickFrame(TICK_TIME_MS, true, 1, false, true)

    world.tickFrame(TICK_TIME_MS + TICK_TIME_MS * 0.25, true, 1, false, true)
    const positionAtQuarterTick = rig.group.position.clone()

    const ticks = world.tickFrame(TICK_TIME_MS + TICK_TIME_MS * 0.75, true, 1, false, true)
    expect(ticks).toBe(0) // still well short of a full next tick
    const positionAtThreeQuarterTick = rig.group.position.clone()

    // Monotonically increasing alpha within the SAME tick window must move the presented pose
    // monotonically from "previous" toward "current" — never backward, never a sudden jump.
    expect(positionAtThreeQuarterTick.y).toBeLessThanOrEqual(positionAtQuarterTick.y)

    world.dispose()
  })

  it('a multi-tick catch-up frame interpolates only between the LAST TWO ticks simulated that frame', async () => {
    const world = await readyWorld()
    const rig = await registerRig(world, [0, 50, 0])
    world.tickFrame(0, true, 1, false, true)

    // A large jump forces several ticks in one call.
    const ticksSimulated = world.tickFrame(1000, true, 1, false, true)
    expect(ticksSimulated).toBeGreaterThan(1)

    const engine = world.getEngine()!
    const carId = rig.vehicle.getCarId()!
    const latestTelemetry = engine.getCarTelemetry(carId)

    // Immediately after a multi-tick frame, alpha is whatever leftover remains — presentation must still
    // be bounded by the two most recent ticks' positions, never equal to some stale, much-earlier pose.
    expect(Math.abs(rig.group.position.y - latestTelemetry.position[1])).toBeLessThan(2)

    world.dispose()
  })
})

describe('render interpolation — multi-vehicle independence', () => {
  it('two vehicles share the exact same alpha but interpolate their OWN independent histories', async () => {
    const world = await readyWorld()
    const rigA = await registerRig(world, [0, 50, 0])
    const rigB = await registerRig(world, [400, 50, 400], 'b')
    world.tickFrame(0, true, 1, false, true)
    world.tickFrame(TICK_TIME_MS, true, 1, false, true)

    const engine = world.getEngine()!
    const telemetryA = engine.getCarTelemetry(rigA.vehicle.getCarId()!)
    const telemetryB = engine.getCarTelemetry(rigB.vehicle.getCarId()!)

    world.tickFrame(TICK_TIME_MS + TICK_TIME_MS / 2, true, 1, false, true)

    // Both vehicles fell by roughly the same amount from the SAME starting height over the SAME real
    // time — their presented Y should be close to each other's (same alpha, same physics), while their
    // X/Z stay at their own distinct spawn offsets (300+ units apart) — proving independent histories,
    // not one vehicle's pose leaking into the other's.
    expect(Math.abs(rigA.group.position.y - rigB.group.position.y)).toBeLessThan(1)
    expect(Math.abs(rigA.group.position.x - rigB.group.position.x)).toBeGreaterThan(300)
    expect(telemetryA.position[0]).not.toBeCloseTo(telemetryB.position[0], 0)

    world.dispose()
  })
})

describe('render interpolation — respawns never interpolate across the discontinuity', () => {
  it('a frame-level respawn (respawnRequest) presents the new pose exactly, with no blend toward the pre-teleport position', async () => {
    const world = await readyWorld()
    const rig = await registerRig(world, [0, 50, 0])
    world.tickFrame(0, true, 1, false, true)
    for (let i = 1; i <= 10; i++) world.tickFrame(i * TICK_TIME_MS, true, 1, false, true) // let it fall

    rig.vehicle.setFrameOptions({
      controls: rig.controlsRef,
      runtime: createVehicleRuntime(),
      vehicleRef: { current: rig.group },
      running: true,
      dodgeDeadzone: 0.5,
      respawnRequest: 1,
      respawnSpec: spawnAt([60, 20, 60]),
    })
    world.tickFrame(11 * TICK_TIME_MS, true, 1, false, true)

    expect(rig.group.position.x).toBeCloseTo(60, 0)
    expect(rig.group.position.y).toBeCloseTo(20, 0)
    expect(rig.group.position.z).toBeCloseTo(60, 0)

    // The very next sub-tick frame must still show the teleport destination (both history slots were
    // collapsed to it), not a blend back toward the pre-teleport position.
    world.tickFrame(11 * TICK_TIME_MS + TICK_TIME_MS / 2, true, 1, false, true)
    expect(rig.group.position.x).toBeGreaterThan(40)

    world.dispose()
  })

  it('a mid-tick respawn directive (onPhysicsTick returning a RespawnSpec) also collapses interpolation history — no blend toward the pre-teleport pose', async () => {
    const world = await readyWorld()
    const target: RespawnSpec = spawnAt([60, 20, 60])
    let fired = false
    const rig = await registerRig(world, [0, 50, 0], 'vehicle', {
      onPhysicsTick: () => {
        if (fired) return undefined
        fired = true
        return target
      },
    })
    world.tickFrame(0, true, 1, false, true)
    world.tickFrame(1000, true, 1, false, true) // large jump — multi-tick catch-up, teleport mid-loop

    expect(rig.group.position.x).toBeCloseTo(60, 0)
    expect(rig.group.position.y).toBeCloseTo(20, 0)
    expect(rig.group.position.z).toBeCloseTo(60, 0)

    world.dispose()
  })
})

describe('render interpolation — pause and resume', () => {
  it('while paused, presentation uses the raw authoritative pose (alpha forced to null), never a stale blend', async () => {
    const world = await readyWorld()
    const rig = await registerRig(world, [0, 50, 0])
    world.tickFrame(0, true, 1, false, true)
    for (let i = 1; i <= 5; i++) world.tickFrame(i * TICK_TIME_MS, true, 1, false, true)

    world.tickFrame(5 * TICK_TIME_MS, false, 1, false, true) // paused, same clock value

    const engine = world.getEngine()!
    const telemetry = engine.getCarTelemetry(rig.vehicle.getCarId()!)
    expect(rig.group.position.x).toBeCloseTo(telemetry.position[0], 4)
    expect(rig.group.position.y).toBeCloseTo(telemetry.position[1], 4)
    expect(rig.group.position.z).toBeCloseTo(telemetry.position[2], 4)

    world.dispose()
  })

  it('resuming after a pause does not cause a backward jump', async () => {
    const world = await readyWorld()
    const rig = await registerRig(world, [0, 50, 0])
    world.tickFrame(0, true, 1, false, true)
    for (let i = 1; i <= 5; i++) world.tickFrame(i * TICK_TIME_MS, true, 1, false, true)

    world.tickFrame(5 * TICK_TIME_MS + 50, false, 1, false, true) // paused for 50ms of real time
    const yWhilePaused = rig.group.position.y

    world.tickFrame(5 * TICK_TIME_MS + 50 + TICK_TIME_MS, true, 1, false, true) // resume, one tick
    const yAfterResume = rig.group.position.y

    // Falling under gravity: Y only ever decreases here (no bounce yet) — resuming must continue that
    // trend, never snap back UP to some earlier, stale height.
    expect(yAfterResume).toBeLessThanOrEqual(yWhilePaused + 1e-6)

    world.dispose()
  })
})

describe('render interpolation — authoritative telemetry is unaffected by the toggle', () => {
  it('onPhysicsTick receives identical authoritative telemetry whether interpolate is true or false', async () => {
    const buildAndRun = async (interpolate: boolean): Promise<CarTelemetry[]> => {
      const world = await readyWorld()
      const seen: CarTelemetry[] = []
      await registerRig(world, [0, 50, 0], 'vehicle', {
        onPhysicsTick: (telemetry) => {
          seen.push(telemetry)
          return undefined
        },
      })
      world.tickFrame(0, true, 1, false, interpolate)
      for (let i = 1; i <= 10; i++) world.tickFrame(i * TICK_TIME_MS, true, 1, false, interpolate)
      world.dispose()
      return seen
    }

    const withoutInterpolation = await buildAndRun(false)
    const withInterpolation = await buildAndRun(true)

    expect(withInterpolation.length).toBe(withoutInterpolation.length)
    for (let i = 0; i < withoutInterpolation.length; i++) {
      expect(withInterpolation[i]!.position).toEqual(withoutInterpolation[i]!.position)
      expect(withInterpolation[i]!.linearVelocity).toEqual(withoutInterpolation[i]!.linearVelocity)
      expect(withInterpolation[i]!.boost).toBe(withoutInterpolation[i]!.boost)
    }
  })

  it('runtime fields (velocity, isOnGround, respawnId) are identical whether interpolate is true or false', async () => {
    const buildAndRun = async (interpolate: boolean) => {
      const world = await readyWorld()
      const vehicle = new PhysicsVehicleController()
      vehicle.registerWithWorld(world, spawnAt([0, 50, 0]), 'vehicle')
      const runtime = createVehicleRuntime()
      vehicle.setFrameOptions({
        controls: { current: controls() },
        runtime,
        vehicleRef: { current: new Group() },
        running: true,
        dodgeDeadzone: 0.5,
        respawnRequest: 0,
        respawnSpec: spawnAt([0, 50, 0]),
      })
      world.tickFrame(0, true, 1, false, interpolate)
      for (let i = 1; i <= 10; i++) world.tickFrame(i * TICK_TIME_MS, true, 1, false, interpolate)
      const snapshot = {
        velocity: runtime.velocity.toArray(),
        isOnGround: runtime.isOnGround,
        respawnId: runtime.respawnId,
      }
      world.dispose()
      return snapshot
    }

    const withoutInterpolation = await buildAndRun(false)
    const withInterpolation = await buildAndRun(true)

    expect(withInterpolation.velocity).toEqual(withoutInterpolation.velocity)
    expect(withInterpolation.isOnGround).toBe(withoutInterpolation.isOnGround)
    expect(withInterpolation.respawnId).toBe(withoutInterpolation.respawnId)
  })
})
