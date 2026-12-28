import { expect, test } from '@playwright/test'
import type {} from '../src/diagnostics/benchmarkProbe'

declare global {
  interface Window {
    arenaFeed: { ticks: number; firstX: number; firstVz: number }
  }
}

test('an arena feed waits for input, switches sides and retries before switching to kickoff', async ({
  page,
}) => {
  test.setTimeout(300000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    localStorage.setItem(
      'AirDojo-settings',
      JSON.stringify({
        version: 1,
        state: { videoSettings: { renderScale: 50, ultraLight: true } },
      }),
    )
    window.arenaFeed = { ticks: 0, firstX: 0, firstVz: 0 }
    window.__AIRDOJO_BENCHMARK__ = {
      onBallTick: ({ position, velocity }) => {
        if (!window.arenaFeed.ticks++) {
          window.arenaFeed.firstX = position[0]
          window.arenaFeed.firstVz = velocity[2]
        }
      },
    }
  })
  await page.goto('/play/arena')
  await page.getByRole('link', { name: 'Backboard rebounds' }).click()
  const pause = page.getByRole('button', { name: /· Pause$/ })
  await expect(pause).toBeVisible({ timeout: 120000 })
  const hud = page.locator('.game-hud-mode')
  const waiting = page.getByText('Drive or boost to start')
  await expect(hud).toContainText('#1 · Left')
  await expect(waiting).toBeVisible()
  await page.keyboard.press('4')
  await expect(hud).toContainText('#2 · Right')
  expect(await page.evaluate(() => window.arenaFeed.ticks)).toBe(0)
  await page.keyboard.down('w')
  await expect.poll(() => page.evaluate(() => window.arenaFeed.ticks)).toBeGreaterThan(10)
  await page.keyboard.up('w')
  const first = await page.evaluate(() => window.arenaFeed)
  expect(first.firstX).toBeGreaterThan(20)
  expect(first.firstVz).toBeLessThan(-30)
  await page.keyboard.press('Backspace')
  await expect(waiting).toBeVisible()
  await expect(hud).toContainText('#2 · Right')
  await page.keyboard.press('3')
  await expect(hud).toContainText('#1 · Left')
  await page.getByRole('button', { name: /^Previous/ }).click()
  await expect(hud).toContainText('#107 · Cross-goal rebound · R')
  await pause.click()
  await page.getByRole('link', { name: 'Choose arena training' }).click()
  await expect(page.locator('canvas')).toHaveCount(0)
  await page.getByRole('link', { name: 'Kickoff' }).click()
  await expect(pause).toBeVisible({ timeout: 120000 })
  await expect(hud).toContainText('Kickoff')
  await expect(page.getByRole('group', { name: 'Spawn position' }).getByRole('button')).toHaveCount(
    6,
  )
  await page.getByRole('button', { name: 'Back Center' }).click()
  await expect(page.getByText(/Accelerate or boost to start/)).toBeVisible()
  await page.keyboard.down('w')
  await expect(page.getByText(/Ball touch detected/)).toBeVisible({ timeout: 45000 })
  await page.keyboard.up('w')
  expect(errors).toEqual([])
})

test('shadow defence shows the incoming ball and returns to the selected setup after a replay', async ({
  page,
}) => {
  test.setTimeout(210000)
  await page.addInitScript(() => {
    localStorage.setItem(
      'AirDojo-settings',
      JSON.stringify({
        version: 1,
        state: {
          videoSettings: { renderScale: 50, ultraLight: true },
          practiceSettings: { simulationSpeed: 2, goalReplayEnabled: true, goalReplayDelay: 0 },
        },
      }),
    )
  })
  await page.goto('/play/arena')
  await page.getByRole('link', { name: 'Shadow defence' }).click()
  await expect(page.getByRole('button', { name: /· Pause$/ })).toBeVisible({ timeout: 120000 })
  await expect(page.getByRole('button', { name: /Ball Cam:/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.keyboard.press('4')
  const hud = page.locator('.game-hud-mode')
  await expect(hud).toContainText('#2 · Right')
  const waiting = page.getByText('Drive or boost to start')
  await page.keyboard.down('w')
  await expect(waiting).toHaveCount(0)
  await page.keyboard.up('w')
  const replay = page.getByRole('region', { name: 'Goal replay' })
  await expect(replay).toContainText('Own Goal', { timeout: 45000 })
  await expect(waiting).toBeVisible({ timeout: 25000 })
  await expect(hud).toContainText('#2 · Right')
  await expect(page.getByRole('button', { name: /Ball Cam:/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
})

test('select a shot, score, persist the checkmark, shuffle and retry the same feed on timeout', async ({
  page,
}) => {
  test.setTimeout(240000)
  await page.addInitScript(() => {
    localStorage.setItem(
      'AirDojo-settings',
      JSON.stringify({
        version: 1,
        state: {
          videoSettings: { renderScale: 50, ultraLight: true },
          practiceSettings: { simulationSpeed: 2, goalReplayEnabled: false },
        },
      }),
    )
  })
  await page.goto('/practice?mode=arena&drill=ground')
  const pause = page.getByRole('button', { name: /· Pause$/ })
  const hud = page.locator('.game-hud-mode')
  const picker = page.getByRole('dialog')
  const waiting = page.getByText('Drive or boost to start')
  await expect(pause).toBeVisible({ timeout: 120000 })
  await page.keyboard.press('1')
  await expect(picker.getByRole('button', { name: /^Shot \d/ })).toHaveCount(107)
  await picker.getByRole('button', { name: /^Shot 3,/ }).click()
  await expect(hud).toContainText('#3 · Straight finish')
  // Let the mapped input gate observe neutral after the dialog closes.
  const neutral = () =>
    page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
  await neutral()
  await page.keyboard.down('w')
  await expect(waiting).toHaveCount(0)
  await expect(hud).toContainText('#4 ·', { timeout: 40000 })
  await page.keyboard.up('w')
  await expect(waiting).toBeVisible()
  await page.getByRole('button', { name: /^Shot list/ }).click()
  await expect(picker.getByRole('button', { name: /^Shot 3,.*completed/ })).toBeVisible()
  await expect(picker.getByRole('button', { name: /^Shot 4,/ })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await picker.getByRole('button', { name: 'Expert', exact: true }).click()
  await expect(picker.getByRole('button', { name: /^Shot \d/ })).toHaveCount(32)
  await picker.getByRole('button', { name: /^Shot 74,/ }).click()
  await expect(hud).toContainText('#74 ·')
  await neutral()
  await page.keyboard.press('2')
  await expect(hud).not.toContainText('#74 ·')
  const current = await hud.innerText()
  await neutral()
  await page.keyboard.down('s')
  await expect(waiting).toHaveCount(0)
  await page.keyboard.up('s')
  await expect(waiting).toBeVisible({ timeout: 45000 })
  expect(await hud.innerText()).toBe(current)
  await page.reload()
  await expect(pause).toBeVisible({ timeout: 120000 })
  await page.keyboard.press('1')
  await expect(picker.getByRole('button', { name: /^Shot 3,.*completed/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(picker).toHaveCount(0)
  await expect(pause).toBeVisible()
})

test('a saved low drive earns a checkmark and advances without a replay', async ({ page }) => {
  test.setTimeout(190000)
  await page.addInitScript(() => {
    localStorage.setItem(
      'AirDojo-settings',
      JSON.stringify({
        version: 1,
        state: {
          videoSettings: { renderScale: 50, ultraLight: true },
          practiceSettings: { simulationSpeed: 2 },
        },
      }),
    )
  })
  await page.goto('/practice?mode=arena&drill=save')
  const pause = page.getByRole('button', { name: /· Pause$/ })
  await expect(pause).toBeVisible({ timeout: 120000 })
  await pause.click()
  await page.getByRole('button', { name: /^Shot list/ }).click()
  const picker = page.getByRole('dialog')
  await picker.getByRole('button', { name: /^Shot 4,/ }).click()
  await expect(pause).toBeVisible()
  await expect(page.locator('.game-hud-mode')).toContainText('#4 · Low drive')
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )
  await page.keyboard.down('w')
  await expect(page.locator('.game-hud-mode')).toContainText('#5 · Low drive', { timeout: 30000 })
  await page.keyboard.up('w')
  await page.keyboard.press('1')
  await expect(picker.getByRole('button', { name: /^Shot 4,.*completed/ })).toBeVisible()
  await expect(picker.getByRole('button', { name: /^Shot 5,/ })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await picker.getByRole('button', { name: 'Wide', exact: true }).click()
  await expect(picker.getByRole('button', { name: /^Shot \d/ })).toHaveCount(40)
  await picker.getByRole('button', { name: /^Shot 110,/ }).click()
  await expect(page.locator('.game-hud-mode')).toContainText('#110 · Steep descent')
  await expect(page.getByRole('button', { name: /Ball Cam:/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByText(/Wide only · 40 shots/)).toBeVisible()
})
