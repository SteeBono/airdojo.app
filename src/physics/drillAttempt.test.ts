import { it, expect } from 'vitest'
import { DrillAttempt } from './drillAttempt'
import { UU_TO_SCENE as u, type AirDojoRigidBodyState } from './coordinates'
function ball(y: number, vy = 0, x = 0): AirDojoRigidBodyState {
  return {
    position: [x * u, 180 * u, -y * u],
    linearVelocity: [0, 0, -vy * u],
    orientation: { quaternion: [0, 0, 0, 1] },
    angularVelocity: [0, 0, 0],
  }
}
const radius = 91 * u
it('counts a goal once, including the last tick', () => {
  const a = new DrillAttempt(false, ball(4900).position, 120)
  a.contact()
  for (let i = 0; i < 119; i++) a.tick(ball(5090), radius, 1)
  expect(a.tick(ball(5220), radius, 1)).toBe('Goal')
  expect(a.tick(ball(5400), radius, 1)).toBeUndefined()
})
it('does not complete an untouched feed or an unplayed save', () => {
  const a = new DrillAttempt(false, ball(4900).position, 120)
  expect(a.tick(ball(5230), radius, 8)).toBe('No touch')
  const b = new DrillAttempt(true, ball(-500).position, 120)
  for (let i = 0; i < 120; i++) b.tick(ball(-3400), radius, 1)
  expect(b.result).toBe('Time up')
})
it('rejects a deflection into blue and waits before crediting a clearance', () => {
  const a = new DrillAttempt(true, ball(-3600).position, 120)
  a.contact()
  for (let i = 0; i < 80; i++) a.tick(ball(-4830, -280), radius, 5)
  expect(a.tick(ball(-5300), radius, 5)).toBe('Conceded')
  const b = new DrillAttempt(true, ball(-4100).position, 120)
  b.contact()
  for (let i = 0; i < 119; i++) b.tick(ball(-3250, 550), radius, 8)
  expect(b.result).toBeNull()
  expect(b.tick(ball(-3100, 550), radius, 8)).toBe('Save')
})
it('runs on simulation time and retries even after a missed shot touched the car', () => {
  const a = new DrillAttempt(false, ball(2600).position, 120)
  a.contact()
  for (let i = 0; i < 599; i++) a.tick(ball(4600, 0, 1800), radius, 5)
  expect(a.remaining(5)).toBe(1)
  expect(a.tick(ball(4600, 0, 1800), radius, 5)).toBe('Time up')
})
