import { it, expect } from 'vitest'
import { ARENA_DRILLS } from '@/physics/arenaDrills'
import { buildPack } from '@/physics/arenaVariations'
import { orderShots, nextShot, readProgress, saveProgress } from './shotOrder'

const shots = buildPack(ARENA_DRILLS[0]!)
it('shuffles only the chosen difficulty and keeps stable shot numbers', () => {
  const order = orderShots(shots, 'Medium', true, () => 0.14)
  expect(new Set(order).size).toBe(24)
  expect(order.every((s) => s.level === 'Medium')).toBe(true)
  expect(order).not.toEqual(orderShots(shots, 'Medium', false))
  expect(shots.map((s) => s.number)).toEqual(Array.from({ length: 107 }, (_, i) => i + 1))
})
it('wraps to the next unfinished shot and allows practice when all are complete', () => {
  const list = shots.slice(0, 4)
  expect(nextShot(list, 3, new Set([1, 2, 4]))).toBe(2)
  expect(nextShot(list, 0, new Set([1, 2, 3, 4]))).toBe(1)
})
it('keeps checkmarks local to one pack and ignores invalid numbers', () => {
  saveProgress('test', new Set([1, 8, 24, 500, -1]))
  expect(readProgress('test', 83)).toEqual(new Set([1, 8, 24]))
  expect(readProgress('other', 83)).toEqual(new Set())
  localStorage.removeItem('AirDojo-shots-v1-test')
})

it('rotates only through the appended shots when Wide is selected', () => {
  for (const [id, count] of [
    ['ground', 24],
    ['save', 40],
    ['shadow', 40],
  ] as const) {
    const pack = buildPack(ARENA_DRILLS.find((d) => d.id === id)!)
    const wide = orderShots(pack, 'Wide', false)
    expect(wide).toEqual(pack.slice(83))
    expect(wide).toHaveLength(count)
    expect(new Set(orderShots(pack, 'Wide', true))).toEqual(new Set(wide))
    expect(nextShot(wide, count - 1, new Set([84, 85]))).toBe(2)
  }
})
