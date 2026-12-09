import { describe, expect, it } from 'vitest'
import {
  createBoostPadEngine,
  ensureStandardBoostPads,
  STANDARD_BOOST_PADS,
  isBoostPadActiveInMask,
} from './boostPads'
import { KICKOFF_SPAWNS } from './kickoffSpawns'
import type { EmbindPhysicsWorld } from './rocketSimBridge'

function fakeWorld() {
  const calls: unknown[][] = []
  let count = 0
  const world = {
    addBoostPad(x: number, y: number, z: number, big: boolean) {
      calls.push([x, y, z, big])
      return count++
    },
    getBoostPadCount: () => count,
    isBoostPadActive: () => true,
    getBoostPadCooldown: () => 0,
    getBoostPadActiveMask: () => -1,
    resetBoostPads() {
      calls.push(['reset'])
    },
    setBoostPadsSuspended(value: boolean) {
      calls.push(['suspend', value])
    },
  } as unknown as EmbindPhysicsWorld
  return { world, calls }
}

describe('boost pad layout and bridge', () => {
  it('uses 28 small and 6 large unique native pad locations', () => {
    expect(STANDARD_BOOST_PADS.filter((p) => p.isBig).length).toBe(6)
    expect(STANDARD_BOOST_PADS.filter((p) => !p.isBig).length).toBe(28)
    expect(new Set(STANDARD_BOOST_PADS.map((p) => p.position.join(','))).size).toBe(34)
  })
  it('registers once even when called again, passes physical Z unchanged', () => {
    const { world, calls } = fakeWorld()
    const engine = createBoostPadEngine(world)!
    ensureStandardBoostPads(engine)
    ensureStandardBoostPads(engine)
    expect(calls.length).toBe(34)
    expect(calls[0]).toEqual([0, -4240, 70, false])
    expect(calls[33]).toEqual([3072, -4096, 73, true])
  })
  it('does not silently append onto a foreign layout', () => {
    const { world } = fakeWorld()
    const engine = createBoostPadEngine(world)!
    engine.add(STANDARD_BOOST_PADS[0]!)
    expect(() => ensureStandardBoostPads(engine)).toThrow()
  })
  it('rejects legacy or incomplete bridges', () => {
    expect(createBoostPadEngine({} as EmbindPhysicsWorld)).toBeUndefined()
  })
  it('preserves unsigned masks, including pad IDs 31 to 33', () => {
    const { world } = fakeWorld()
    const engine = createBoostPadEngine(world)!
    expect(engine.activeMask(0)).toBe(0xffffffff)
    expect(isBoostPadActiveInMask(0x80000000, 31)).toBe(true)
    expect(isBoostPadActiveInMask(2, 33)).toBe(true)
    expect(isBoostPadActiveInMask(2, 32)).toBe(false)
  })
  it('forwards reset and suspension to the native world', () => {
    const { world, calls } = fakeWorld()
    const engine = createBoostPadEngine(world)!
    engine.reset()
    engine.setSuspended(true)
    engine.setSuspended(false)
    expect(calls).toEqual([['reset'], ['suspend', true], ['suspend', false]])
  })
  it('includes five official spawns plus the old straight setup, all aimed toward center', () => {
    expect(KICKOFF_SPAWNS.length).toBe(6)
    for (const { x, y, yaw } of KICKOFF_SPAWNS) {
      // Diagonal spawns point diagonally inward, not precisely at the ball (as in SOCCAR).
      expect((-x * Math.cos(yaw) - y * Math.sin(yaw)) / Math.hypot(x, y)).toBeGreaterThan(0.99)
    }
  })
})
