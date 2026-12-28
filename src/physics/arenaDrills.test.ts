// @vitest-environment node
import { vi, beforeAll, afterAll, it, expect } from 'vitest'
import { PhysicsWorldController } from '@/vehicle/PhysicsWorldController'
import { ZERO_CAR_CONTROLS, ARENA_WORLD_BOUNDS } from './engine'
import { ARENA_DRILLS } from './arenaDrills'
import { buildPack, LEVELS } from './arenaVariations'
import { arenaSetup } from './arenaSetup'
import { DrillAttempt } from './drillAttempt'
import { UU_TO_SCENE as u } from './coordinates'

const world = new PhysicsWorldController()
beforeAll(async () => {
  world.recreate({
    tickRate: 120,
    ballEnabled: true,
    arenaGeometry: true,
    bounds: ARENA_WORLD_BOUNDS,
  })
  await vi.waitFor(() => expect(world.initializationError ?? world.isReady).toBe(true), {
    timeout: 20000,
  })
}, 30000)
afterAll(() => world.dispose())

it('gives every drill a unique link', () => {
  expect(new Set(ARENA_DRILLS.map((d) => d.id)).size).toBe(ARENA_DRILLS.length)
})
for (const drill of ARENA_DRILLS) {
  const { id } = drill
  const shots = buildPack(drill)
  it(id + ' preserves the original three and provides distinct launches', () => {
    const defence = id === 'save' || id === 'shadow'
    const wideAttack = ['ground', 'aerial', 'double-tap', 'wall-shot', 'backboard'].includes(id)
    const extra = defence ? [0, 8, 12, 20] : wideAttack ? [0, 4, 8, 12] : [0, 0, 0, 0]
    expect(shots).toHaveLength(83 + extra.reduce((a, b) => a + b))
    expect(shots.every((s, i) => s.number === i + 1 && Boolean(s.wide) === i >= 83)).toBe(true)
    expect(shots.slice(0, 3)).toMatchObject(drill.setups)
    expect(new Set(shots.map((s) => JSON.stringify([s.car, s.ball, s.velocity]))).size).toBe(
      shots.length,
    )
    if (defence) {
      const high = shots.filter((s) => s.wide && s.ball[2] >= 1500)
      expect(high.length).toBeGreaterThanOrEqual(12)
      if (id === 'save') {
        const expert = shots.filter((s) => s.level === 'Expert')
        expect(expert.filter((s) => s.aim[1] < s.car[1]).length).toBeGreaterThanOrEqual(20)
        expect(expert.filter((s) => s.ball[2] < 125)).toHaveLength(2)
      }
    }
    let previousMean = 0
    for (const level of LEVELS) {
      const pack = shots.filter((s) => s.level === level)
      expect(pack).toHaveLength(20 + extra[LEVELS.indexOf(level)]!)
      expect(new Set(pack.map((s) => s.car.join(','))).size).toBe(pack.length)
      const speeds = pack.map((s) => Math.hypot(...s.velocity))
      expect(new Set(speeds.map(Math.round)).size).toBeGreaterThanOrEqual(8)
      const mean = speeds.reduce((a, b) => a + b) / speeds.length
      expect(mean).toBeGreaterThan(previousMean)
      previousMean = mean
    }
  })
  // Check all trajectories against native arena geometry, without a car.
  for (const s of shots) {
    it(id + ' #' + s.number + ' ' + s.level + ' / ' + s.name, () => {
      const engine = world.getEngine()!
      const { feed, spawn } = arenaSetup(s)
      world.resetBall()
      world.setBallState(feed)
      expect(Math.hypot(...spawn.orientation.quaternion)).toBeCloseTo(1)
      const frames = Array.from({ length: 72 }, () => {
        engine.step(6)
        const {
          position: [x, z, y],
          linearVelocity: [vx, , vy],
        } = engine.getBallTelemetry()
        return { x: x / u, y: -y / u, z: z / u, vx: vx / u, vy: -vy / u }
      })
      const peak = Math.max(...frames.map((f) => f.z))
      expect(peak).toBeLessThan(1940)
      expect(Math.hypot(s.car[0] - s.ball[0], s.car[1] - s.ball[1])).toBeGreaterThan(350)
      expect(Math.abs(s.car[0])).toBeLessThan(3780)
      expect(Math.abs(s.car[1])).toBeLessThan(4850)
      expect(Math.hypot(...s.velocity)).toBeLessThan(6000)
      expect(Math.min(...frames.map((f) => f.z))).toBeGreaterThan(75)
      expect(frames.some((f) => f.y > 5214)).toBe(false)
      if (id === 'save' || id === 'shadow') {
        expect(frames.some((f) => f.y < -5214 && Math.abs(f.x) < 810 && f.z < 555)).toBe(true)
        if (id === 'shadow') {
          expect(s.aim[1]).toBeLessThan(s.car[1])
          expect(s.ball[1]).toBeGreaterThan(s.car[1])
        } else if (!s.wide && s.level !== 'Expert') expect(s.aim[1]).toBeGreaterThan(s.car[1])
        if (s.wide) expect(Math.abs(s.ball[0])).toBeGreaterThan(2650)
      } else if (id === 'backboard') {
        expect(frames.some((f) => f.y > 4850 && f.vy < 0 && f.z > 730)).toBe(true)
      } else if (id === 'wall-pass') {
        expect(frames.some((f) => Math.abs(f.x) > 3700 && f.vx * f.x < 0 && f.z > 400)).toBe(true)
      } else if (id === 'wall-shot' || (id === 'air-dribble' && s.ball[2] === 94)) {
        expect(
          frames.some((f) => Math.abs(f.x) > 3900 && f.z > 230),
          'peak ' + peak,
        ).toBe(true)
      } else if (id === 'ground') {
        expect(peak).toBeLessThan(125)
      } else if (id === 'backfield') {
        expect(frames.some((f) => f.y > 0 && f.z > 450)).toBe(true)
      } else expect(peak).toBeGreaterThan(id === 'air-dribble' ? 300 : 650)
    })
  }
}

// Share one native slot. Removing a car is not supported by all bridge builds.
let player: number | undefined
function attempt(shot: ReturnType<typeof buildPack>[number], defence: boolean, throttle: number) {
  const engine = world.getEngine()!
  const car = (player ??= engine.spawnCarOctane())
  engine.setBallImpactCapture!(true)
  const { feed, spawn } = arenaSetup(shot)
  engine.setCarState(car, { ...spawn, angularVelocity: [0, 0, 0], linearVelocity: [0, 0, 0] }, 100)
  engine.setCarControls(car, { ...ZERO_CAR_CONTROLS, throttle })
  world.setBallState(feed)
  const round = new DrillAttempt(defence, feed.position, 120)
  for (let tick = 0; tick < 960 && !round.result; tick++) {
    engine.step(1)
    if (engine.getBallImpacts!().some((hit) => hit.nativeCarId !== undefined)) round.contact()
    round.tick(engine.getBallTelemetry(), world.getBallRadius(), 8)
  }
  return round.result
}

it('scores a native ground shot and a save after real car impacts', () => {
  for (const id of ['ground', 'save']) {
    const shot = buildPack(ARENA_DRILLS.find((d) => d.id === id)!)[id === 'ground' ? 2 : 3]!
    expect(attempt(shot, id === 'save', 1)).toBe(id === 'save' ? 'Save' : 'Goal')
  }
})

it('requires more than waiting or driving straight for every Expert save', () => {
  for (const drill of ARENA_DRILLS) {
    if (drill.id !== 'save' && drill.id !== 'shadow') continue
    for (const shot of buildPack(drill).filter((s) => s.level === 'Expert')) {
      const label = drill.id + ' #' + shot.number
      expect(attempt(shot, true, 0), label).toBe('Conceded')
      expect(attempt(shot, true, 1), label).not.toBe('Save')
    }
  }
})
