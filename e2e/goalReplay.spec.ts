import { expect, test } from '@playwright/test'
import type {} from '../src/diagnostics/benchmarkProbe'

declare global {
  interface Window {
    replayTicks: number
    enteredNetAt: number
    ballTicks: number
    launched: boolean
  }
}

test('a live Free Play goal freezes physics until replay ends or is skipped', async ({ page }) => {
  test.setTimeout(180000)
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
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    const pad = {
      index: 0,
      id: 'DualSense Wireless Controller',
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons,
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
    window.addEventListener('confirm-replay', (event) => {
      const pressed = (event as CustomEvent<boolean>).detail
      buttons[0] = { pressed, touched: pressed, value: Number(pressed) }
    })
    window.enteredNetAt = 0
    window.replayTicks = 0
    window.ballTicks = 0
    window.launched = false
    window.__AIRDOJO_BENCHMARK__ = {
      onCarTick: ({ velocity }) => {
        window.replayTicks++
        if (window.enteredNetAt && velocity[2] > 10 && velocity[1] > 5) window.launched = true
      },
      onBallTick: ({ position }) => {
        window.ballTicks++
        // Hold Cross from just inside the net through the first cut.
        if (!window.enteredNetAt && position[2] < -111) {
          window.enteredNetAt = window.replayTicks
          buttons[0] = { pressed: true, touched: true, value: 1 }
        }
      },
    }
  })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.text().includes('Shader Error')) errors.push(m.text())
  })
  await page.goto('/play')
  await page.getByRole('link', { name: 'Arena', exact: true }).click()
  await page.getByRole('link', { name: 'Free Play' }).click()
  const pause = page.getByRole('button', { name: /· Pause$/ })
  await expect(pause).toBeVisible({ timeout: 120000 })
  const replay = page.getByRole('region', { name: 'Goal replay' })
  await expect.poll(() => page.evaluate(() => window.replayTicks)).toBeGreaterThan(30)
  const score = async () => {
    await page.keyboard.down('w')
    try {
      await expect(page.getByRole('status', { name: 'Goal celebration' })).toBeVisible({
        timeout: 45000,
      })
      await expect(replay).toBeVisible({ timeout: 30000 })
    } finally {
      await page.keyboard.up('w')
    }
    await expect(replay).toContainText('km/h')
  }
  await score()
  await expect(replay).toContainText('5.0 s')
  const ticks = () => page.evaluate(() => window.replayTicks)
  const frozen = await ticks()
  await page.evaluate(async () => {
    for (let i = 0; i < 4; i++)
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  })
  expect(await ticks()).toBe(frozen)
  const entered = await page.evaluate(() => window.enteredNetAt)
  expect(entered).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.launched)).toBe(true)
  expect(frozen - (await page.evaluate(() => window.ballTicks))).toBeGreaterThanOrEqual(230)
  expect(frozen - entered).toBeGreaterThanOrEqual(230)
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('confirm-replay', { detail: false })),
  )
  await expect(replay).toBeVisible()
  await pause.click()
  await expect(page.getByRole('heading', { name: 'Game paused' })).toBeVisible()
  await expect(page.getByRole('slider', { name: 'Goal replay' })).toHaveAttribute(
    'aria-valuetext',
    '5 s',
  )
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await expect(replay).toBeVisible()
  await page.evaluate(async () => {
    for (let i = 0; i < 3; i++)
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  })
  await page.keyboard.press('Backspace')
  await expect(replay).toBeVisible()
  await page.keyboard.press('x')
  await expect(replay).toHaveCount(0)
  await expect.poll(ticks).toBeGreaterThan(frozen + 10)
  await score()
  const secondFrozen = await ticks()
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('confirm-replay', { detail: true })),
  )
  await expect(replay).toHaveCount(0, { timeout: 3000 })
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('confirm-replay', { detail: false })),
  )
  await expect.poll(ticks).toBeGreaterThan(secondFrozen + 10)
  await score()
  await expect(replay).toHaveCount(0, { timeout: 20000 })
  await expect(page.getByRole('group', { name: 'Free play ball controls' })).toBeVisible()
  expect(errors).toEqual([])
})

test('goal replay duration persists and can be disabled', async ({ page }) => {
  await page.goto('/settings')
  const practice = page.getByRole('button', { name: 'Practice', exact: true })
  await practice.click()
  await expect(page.getByRole('heading', { name: 'Arena Free Play' })).toBeVisible()
  const delay = page.getByRole('slider', { name: 'Replay delay' })
  await expect(delay).toHaveAttribute('aria-valuetext', '2 s')
  await page.getByRole('button', { name: 'Increase Replay delay' }).click()
  const duration = page.getByRole('slider', { name: 'Goal replay' })
  await expect(duration).toHaveAttribute('aria-valuetext', '5 s')
  await page.getByRole('button', { name: 'Increase Goal replay' }).click()
  await page.reload()
  await practice.click()
  await expect(delay).toHaveAttribute('aria-valuetext', '2.5 s')
  await expect(duration).toHaveAttribute('aria-valuetext', '6 s')
  const enabled = page.getByRole('switch', { name: 'Goals and replays' })
  await enabled.click()
  await page.reload()
  await practice.click()
  await expect(enabled).toHaveAttribute('aria-checked', 'false')
  await expect(duration).toHaveCount(0)
  await expect(delay).toHaveCount(0)
  await enabled.click()
  await expect(duration).toHaveAttribute('aria-valuetext', '6 s')
  await expect(delay).toHaveAttribute('aria-valuetext', '2.5 s')
  await page.getByRole('button', { name: 'Video', exact: true }).click()
  await expect(page.getByRole('switch', { name: 'Show FPS counter' })).toHaveAttribute(
    'aria-checked',
    'false',
  )
})

test('disabled goals leave the live ball and car in continuous play', async ({ page }) => {
  test.setTimeout(150000)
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
    window.enteredNetAt = 0
    window.ballTicks = 0
    window.__AIRDOJO_BENCHMARK__ = {
      onBallTick: ({ position }) => {
        window.ballTicks++
        if (!window.enteredNetAt && position[2] < -113) window.enteredNetAt = window.ballTicks
        if (window.enteredNetAt && Math.abs(position[2]) < 0.01) window.launched = true
      },
    }
  })
  await page.goto('/play')
  await page.getByRole('link', { name: 'Arena', exact: true }).click()
  await page.getByRole('link', { name: 'Free Play' }).click()
  await expect
    .poll(() => page.evaluate(() => window.ballTicks), { timeout: 90000 })
    .toBeGreaterThan(30)
  await page.keyboard.down('w')
  await expect
    .poll(() => page.evaluate(() => window.enteredNetAt), { timeout: 45000 })
    .toBeGreaterThan(0)
  await page.keyboard.up('w')
  await expect
    .poll(() => page.evaluate(() => window.ballTicks - window.enteredNetAt))
    .toBeGreaterThan(300)
  expect(await page.evaluate(() => !!window.launched)).toBe(false)
  await expect(page.getByRole('region', { name: 'Goal replay' })).toHaveCount(0)
  await expect(page.getByRole('status', { name: 'Goal celebration' })).toHaveCount(0)
})
