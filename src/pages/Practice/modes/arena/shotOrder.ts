import type { ArenaShot, Difficulty } from '@/physics/arenaVariations'

export function orderShots(
  pack: ArenaShot[],
  level: Difficulty,
  shuffled: boolean,
  random = Math.random,
) {
  const list = pack.filter(
    (s) => level === 'All' || s.level === level || (level === 'Wide' && s.wide),
  )
  if (shuffled) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[list[i], list[j]] = [list[j]!, list[i]!]
    }
  }
  return list
}

export function nextShot(list: ArenaShot[], current: number, done: ReadonlySet<number>) {
  for (let i = 1; i < list.length; i++) {
    const next = (current + i) % list.length
    if (!done.has(list[next]!.number)) return next
  }
  return (current + 1) % list.length
}

const key = (id: string) => 'AirDojo-shots-v1-' + id
export function readProgress(id: string, count: number): Set<number> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key(id)) ?? '[]')
    if (Array.isArray(stored))
      return new Set(stored.filter((n) => Number.isInteger(n) && n >= 1 && n <= count))
  } catch {
    /* Keep progress in memory if storage is blocked. */
  }
  return new Set()
}
export function saveProgress(id: string, done: ReadonlySet<number>) {
  try {
    localStorage.setItem(key(id), JSON.stringify([...done]))
  } catch {
    /* Session remains playable. */
  }
}
export function launchSpeed(shot: ArenaShot) {
  return Math.round(Math.hypot(...shot.velocity) * 0.036)
}
