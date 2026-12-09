import type { EmbindPhysicsWorld } from './rocketSimBridge'

/** Authored RocketSim UU, Z-up. The physical Z is not the ground-rendering height. */
export interface BoostPadDefinition {
  position: readonly [number, number, number]
  isBig: boolean
}

export interface BoostPadEngine {
  add(definition: BoostPadDefinition): number
  count(): number
  isActive(id: number): boolean
  cooldown(id: number): number
  activeMask(firstId: number): number
  reset(): void
  setSuspended(suspended: boolean): void
}

export function createBoostPadEngine(world: EmbindPhysicsWorld): BoostPadEngine | undefined {
  if (
    !world.addBoostPad ||
    !world.getBoostPadCount ||
    !world.isBoostPadActive ||
    !world.getBoostPadCooldown ||
    !world.getBoostPadActiveMask ||
    !world.resetBoostPads ||
    !world.setBoostPadsSuspended
  )
    return undefined
  return {
    add({ position: [x, y, z], isBig }) {
      const id = world.addBoostPad!(x, y, z, isBig)
      if (id < 0) throw new Error('Native boost pad registration failed')
      return id
    },
    count: () => world.getBoostPadCount!(),
    isActive: (id) => world.isBoostPadActive!(id),
    cooldown: (id) => world.getBoostPadCooldown!(id),
    activeMask: (firstId) => world.getBoostPadActiveMask!(firstId) >>> 0,
    reset: () => world.resetBoostPads!(),
    setSuspended: (suspended) => world.setBoostPadsSuspended!(suspended),
  }
}

// RocketSim pinned RLConst::BoostPads::LOCS_SMALL_SOCCAR / LOCS_BIG_SOCCAR.
const small: readonly (readonly [number, number])[] = [
  [0, -4240],
  [-1792, -4184],
  [1792, -4184],
  [-940, -3308],
  [940, -3308],
  [0, -2816],
  [-3584, -2484],
  [3584, -2484],
  [-1788, -2300],
  [1788, -2300],
  [-2048, -1036],
  [0, -1024],
  [2048, -1036],
  [-1024, 0],
  [1024, 0],
  [-2048, 1036],
  [0, 1024],
  [2048, 1036],
  [-1788, 2300],
  [1788, 2300],
  [-3584, 2484],
  [3584, 2484],
  [0, 2816],
  [-940, 3308],
  [940, 3308],
  [-1792, 4184],
  [1792, 4184],
  [0, 4240],
]
const big: readonly (readonly [number, number])[] = [
  [-3584, 0],
  [3584, 0],
  [-3072, 4096],
  [3072, 4096],
  [-3072, -4096],
  [3072, -4096],
]
export const STANDARD_BOOST_PADS: readonly BoostPadDefinition[] = [
  ...small.map(([x, y]): BoostPadDefinition => ({ position: [x, y, 70], isBig: false })),
  ...big.map(([x, y]): BoostPadDefinition => ({ position: [x, y, 73], isBig: true })),
]

/** Only use on a dedicated empty world or one already initialized by this function.
 * StrictMode and retries must never append duplicate pads. */
export function ensureStandardBoostPads(engine: BoostPadEngine): void {
  const count = engine.count()
  if (count === STANDARD_BOOST_PADS.length) return
  if (count !== 0)
    throw new Error('Expected an empty or already initialized kickoff boost pad layout')
  STANDARD_BOOST_PADS.forEach((pad, index) => {
    if (engine.add(pad) !== index) throw new Error('Unexpected boost pad ID')
  })
}

export function isBoostPadActiveInMask(mask: number, id: number): boolean {
  return (mask & (1 << (id % 32))) !== 0
}
