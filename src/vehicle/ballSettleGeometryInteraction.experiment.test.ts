// @vitest-environment node

import { describe, expect, it } from 'vitest'
import { CURATED_COURSES } from '@/maps/courses/registry'
import { spawnPointToThree } from '@/maps/componentTransform'
import type { PlatformComponent } from '@/maps/types'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { createPhysicsEngine } from '@/physics/engine'
import { PhysicsWorldController } from './PhysicsWorldController'
import { PhysicsVehicleController, type VehicleFrameOptions } from './PhysicsVehicleController'
import { createVehicleRuntime } from './vehicleRuntime'

function zeroControls() {
  return {
    throttle: 0,
    steer: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    jump: false,
    boost: false,
    handbrake: false,
  }
}

function waitForReady(world: PhysicsWorldController): Promise<void> {
  return new Promise((resolve) => {
    const check = () => (world.isReady ? resolve() : setTimeout(check, 5))
    check()
  })
}

const map = CURATED_COURSES[0]!.map
const platforms = map.components.filter((c): c is PlatformComponent => c.type === 'platform')
const spawn = map.spawnPoints[0]!
const platform = platforms.find((p) => p.id === spawn.platformComponentId)!
const surfaceYScene = (platform.transform.position[2] + platform.halfExtents[2]) * UU_TO_SCENE
const { position: spawnScenePos } = spawnPointToThree(spawn)

describe('Ball settling and native geometry interaction', () => {
  it("baseline: a ball enabled BEFORE geometry registration (recreate()'s safe ordering), resting on that custom geometry, stays stable with no settling involved", async () => {
    const world = new PhysicsWorldController()
    world.recreate({
      tickRate: 120,
      nativeMap: map,
      ballEnabled: true,
    })
    await waitForReady(world)
    const engine = world.getEngine()!
    const radius = engine.getBallRadius()

    world.setBallState({
      position: [spawnScenePos[0], surfaceYScene + radius, spawnScenePos[2]],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    world.tickFrame(0, true, 1, false)

    const positions: number[] = []
    const velocities: number[] = []
    const SAMPLES = 1200 // 10 seconds at 120Hz
    for (let i = 0; i < SAMPLES; i++) {
      world.tickFrame((i + 2) * (1000 / 120), true, 1, false)
      const t = engine.getBallTelemetry()
      positions.push(t.position[1])
      velocities.push(Math.hypot(t.linearVelocity[0], t.linearVelocity[1], t.linearVelocity[2]))
    }

    console.log('[baseline] final position Y:', positions.at(-1), 'first:', positions[0])
    console.log('[baseline] position drift (last - first):', positions.at(-1)! - positions[0]!)
    console.log(
      '[baseline] speed every 100 ticks:',
      velocities.filter((_, i) => i % 100 === 0),
    )
    // Bounded — not the known-limitation's visible, multi-unit sink (see the "calibration" test below).
    expect(Math.abs(positions.at(-1)! - positions[0]!)).toBeLessThan(0.1)
    expect(velocities.at(-1)!).toBeLessThan(1)

    world.dispose()
  })

  it('settle interaction: a vehicle settling (settleTicks) with an already-enabled ball resting on the SAME custom geometry — does the restore cycle destabilize it?', async () => {
    const world = new PhysicsWorldController()
    world.recreate({
      tickRate: 120,
      nativeMap: map,
      ballEnabled: true,
    })
    await waitForReady(world)
    const engine = world.getEngine()!
    const radius = engine.getBallRadius()

    world.setBallState({
      position: [spawnScenePos[0], surfaceYScene + radius, spawnScenePos[2]],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    world.tickFrame(0, true, 1, false)
    // Let it settle into genuine rest first, same as the baseline, before the vehicle ever touches
    // down — isolates "did the settle cycle destabilize an ALREADY-stable ball" from "was it ever
    // stable to begin with".
    for (let i = 0; i < 60; i++) world.tickFrame((i + 2) * (1000 / 120), true, 1, false)
    const preSettle = engine.getBallTelemetry()
    console.log('[settle] ball position before vehicle settle:', preSettle.position)

    // Vehicle spawned far from the ball (a different platform entirely) so no physical car-ball
    // collision can explain any change observed in the ball afterward — any change must come from the
    // settle mechanism itself (the ball disable/restore cycle), not a collision.
    const farSpawn = map.spawnPoints[map.spawnPoints.length - 1]!
    const farPlatform = platforms.find((p) => p.id === farSpawn.platformComponentId)!
    console.log(
      '[settle] vehicle uses a different platform than the ball:',
      farPlatform.id !== platform.id,
    )

    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(
      world,
      { ...spawnPointToThree(farSpawn), boostAmount: 100 },
      'player',
      60,
    )

    const postSettle = engine.getBallTelemetry()
    console.log('[settle] ball position immediately after vehicle settle:', postSettle.position)
    console.log(
      '[settle] ball velocity immediately after vehicle settle:',
      postSettle.linearVelocity,
    )
    console.log(
      '[settle] ball angular velocity immediately after vehicle settle:',
      postSettle.angularVelocity,
    )
    console.log(
      '[settle] ball orientation immediately after vehicle settle:',
      postSettle.orientation,
    )

    // Now continue NORMAL simulation (no more settling) and watch for the known-limitation drift
    // signature: a slow, non-physical sink with monotonically growing internal velocity that never
    // resolves into stable rest, over the SAME duration as the baseline above for a fair comparison.
    const positions: number[] = []
    const velocities: number[] = []
    const SAMPLES = 1200 // 10 seconds at 120Hz
    for (let i = 0; i < SAMPLES; i++) {
      world.tickFrame((i + 62) * (1000 / 120), true, 1, false)
      const t = engine.getBallTelemetry()
      positions.push(t.position[1])
      velocities.push(Math.hypot(t.linearVelocity[0], t.linearVelocity[1], t.linearVelocity[2]))
    }

    console.log('[settle] final position Y:', positions.at(-1), 'first after settle:', positions[0])
    console.log('[settle] position drift (last - first):', positions.at(-1)! - positions[0]!)
    console.log(
      '[settle] speed every 100 ticks:',
      velocities.filter((_, i) => i % 100 === 0),
    )
    // Immediate restoration must be exact — not "close enough".
    expect(postSettle.position).toEqual(preSettle.position)
    expect(postSettle.linearVelocity).toEqual(preSettle.linearVelocity)
    // Bounded afterward too — not the known-limitation's visible, multi-unit sink.
    expect(Math.abs(positions.at(-1)! - positions[0]!)).toBeLessThan(0.1)
    expect(velocities.at(-1)!).toBeLessThan(1)

    world.dispose()
  })

  it('respawn-settle interaction: a vehicle RESPAWN with settleTicks while the ball rests on the same custom geometry', async () => {
    const world = new PhysicsWorldController()
    world.recreate({
      tickRate: 120,
      nativeMap: map,
      ballEnabled: true,
    })
    await waitForReady(world)
    const engine = world.getEngine()!
    const radius = engine.getBallRadius()

    const vehicle = new PhysicsVehicleController()
    const farSpawn = map.spawnPoints[map.spawnPoints.length - 1]!
    vehicle.registerWithWorld(world, { ...spawnPointToThree(farSpawn), boostAmount: 100 }, 'player') // no settle
    const baseOptions: VehicleFrameOptions = {
      controls: { current: zeroControls() },
      runtime: createVehicleRuntime(),
      vehicleRef: undefined,
      running: true,
      dodgeDeadzone: 0.5,
      respawnRequest: 0,
      respawnSpec: {
        ...spawnPointToThree(farSpawn),
        boostAmount: 100,
      },
    }
    vehicle.setFrameOptions(baseOptions)
    world.tickFrame(0, true, 1, false)

    world.setBallState({
      position: [spawnScenePos[0], surfaceYScene + radius, spawnScenePos[2]],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    for (let i = 0; i < 60; i++) world.tickFrame((i + 2) * (1000 / 120), true, 1, false)
    const preRespawn = engine.getBallTelemetry()
    console.log('[respawn] ball position before vehicle respawn-settle:', preRespawn.position)

    vehicle.setFrameOptions({
      ...baseOptions,
      respawnRequest: 1,
      settleTicks: 60,
    })
    world.tickFrame(62 * (1000 / 120), true, 1, false)

    const postRespawn = engine.getBallTelemetry()
    console.log('[respawn] ball position immediately after respawn-settle:', postRespawn.position)
    console.log(
      '[respawn] ball velocity immediately after respawn-settle:',
      postRespawn.linearVelocity,
    )

    const positions: number[] = []
    const velocities: number[] = []
    const SAMPLES = 1200 // 10 seconds at 120Hz
    for (let i = 0; i < SAMPLES; i++) {
      world.tickFrame((i + 63) * (1000 / 120), true, 1, false)
      const t = engine.getBallTelemetry()
      positions.push(t.position[1])
      velocities.push(Math.hypot(t.linearVelocity[0], t.linearVelocity[1], t.linearVelocity[2]))
    }
    console.log(
      '[respawn] final position Y:',
      positions.at(-1),
      'first after settle:',
      positions[0],
    )
    console.log('[respawn] position drift (last - first):', positions.at(-1)! - positions[0]!)
    console.log(
      '[respawn] speed every 100 ticks:',
      velocities.filter((_, i) => i % 100 === 0),
    )
    expect(postRespawn.position).toEqual(preRespawn.position)
    expect(postRespawn.linearVelocity).toEqual(preRespawn.linearVelocity)
    expect(Math.abs(positions.at(-1)! - positions[0]!)).toBeLessThan(0.1)
    expect(velocities.at(-1)!).toBeLessThan(1)

    world.dispose()
  })

  it('calibration: the ACTUAL known-bad ordering (geometry registered BEFORE the ball is ever enabled) against this same geometry/position, for magnitude comparison', async () => {
    const engine = await createPhysicsEngine(120)
    engine.loadNativeMapGeometry(map) // geometry FIRST
    engine.setBallEnabled(true) // ball enabled AFTER — the known-bad ordering
    const radius = engine.getBallRadius()

    engine.setBallState({
      position: [spawnScenePos[0], surfaceYScene + radius, spawnScenePos[2]],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })

    const positions: number[] = []
    const velocities: number[] = []
    const SAMPLES = 1200 // 10 seconds at 120Hz
    for (let i = 0; i < SAMPLES; i++) {
      engine.step(1)
      const t = engine.getBallTelemetry()
      positions.push(t.position[1])
      velocities.push(Math.hypot(t.linearVelocity[0], t.linearVelocity[1], t.linearVelocity[2]))
    }

    console.log('[calibration] final position Y:', positions.at(-1), 'first:', positions[0])
    console.log('[calibration] position drift (last - first):', positions.at(-1)! - positions[0]!)
    console.log(
      '[calibration] speed every 100 ticks:',
      velocities.filter((_, i) => i % 100 === 0),
    )
    // Bounded-not-unbounded, per this codebase's existing KNOWN LIMITATION test convention
    // (rocketSimBridge.ball.test.ts) — documents that the bad ordering really is dramatically worse
    // than every settle-interaction scenario above, without pinning an exact fragile magnitude.
    expect(Math.abs(positions.at(-1)! - positions[0]!)).toBeGreaterThan(0.5)
    expect(velocities.at(-1)!).toBeGreaterThan(10)

    engine.dispose()
  })

  it('realistic-timing interaction: the ball is still FALLING (never yet touched the geometry) at the exact moment a vehicle settles — first contact is established AFTER the disable/restore cycle, not before', async () => {
    const world = new PhysicsWorldController()
    world.recreate({
      tickRate: 120,
      nativeMap: map,
      ballEnabled: true,
    })
    await waitForReady(world)
    const engine = world.getEngine()!
    const radius = engine.getBallRadius()

    // High above the platform, falling freely — has NOT yet made first contact with the custom
    // geometry when the vehicle settle interrupts it below.
    world.setBallState({
      position: [spawnScenePos[0], surfaceYScene + radius + 50, spawnScenePos[2]],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    world.tickFrame(0, true, 1, false)
    // A few ticks of genuine free-fall first (confirms it's actually falling, not already resting).
    for (let i = 0; i < 10; i++) world.tickFrame((i + 2) * (1000 / 120), true, 1, false)
    const preSettle = engine.getBallTelemetry()
    console.log('[realistic] ball position before settle (still falling):', preSettle.position)
    console.log(
      '[realistic] ball velocity before settle (still falling):',
      preSettle.linearVelocity,
    )
    expect(preSettle.linearVelocity[1]).toBeLessThan(0) // sanity: genuinely falling

    const farSpawn = map.spawnPoints[map.spawnPoints.length - 1]!
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(
      world,
      { ...spawnPointToThree(farSpawn), boostAmount: 100 },
      'player',
      60,
    )

    const postSettle = engine.getBallTelemetry()
    console.log('[realistic] ball position immediately after settle:', postSettle.position)
    console.log('[realistic] ball velocity immediately after settle:', postSettle.linearVelocity)
    // The disable/restore cycle must preserve the falling state exactly — not reset it to rest.
    expect(postSettle.position).toEqual(preSettle.position)
    expect(postSettle.linearVelocity).toEqual(preSettle.linearVelocity)

    // Continue normal simulation through first contact and settling — watch for the known-limitation
    // drift signature once contact is actually established.
    const positions: number[] = []
    const velocities: number[] = []
    const SAMPLES = 1200 // 10 seconds at 120Hz
    for (let i = 0; i < SAMPLES; i++) {
      world.tickFrame((i + 12) * (1000 / 120), true, 1, false)
      const t = engine.getBallTelemetry()
      positions.push(t.position[1])
      velocities.push(Math.hypot(t.linearVelocity[0], t.linearVelocity[1], t.linearVelocity[2]))
    }

    console.log(
      '[realistic] final position Y:',
      positions.at(-1),
      'settled near surface?',
      surfaceYScene + radius,
    )
    console.log(
      '[realistic] speed every 100 ticks:',
      velocities.filter((_, i) => i % 100 === 0),
    )
    console.log(
      '[realistic] position every 100 ticks:',
      positions.filter((_, i) => i % 100 === 0),
    )

    // Genuinely settles (decays to rest), within a normal bounce-then-rest tolerance of the expected
    // surface height — not the known-limitation's never-resolving, ever-growing drift.
    expect(velocities.at(-1)!).toBeLessThan(0.01)
    expect(Math.abs(positions.at(-1)! - (surfaceYScene + radius))).toBeLessThan(1)

    world.dispose()
  })
})
