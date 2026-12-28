import { expect, test, type Page } from '@playwright/test'
import type { BenchmarkProbe } from '../src/diagnostics/benchmarkProbe'

type TrajectoryTestWindow = Window & {
  __AIRDOJO_BENCHMARK__?: BenchmarkProbe
  trajectoryTest?: { maxSpeed: number; maxCarSpeed: number; maxNativeStepTicks: number }
}

async function ready(page: Page) {
  // Wait for the actual gameplay HUD, not merely the absence of a loading element.
  await expect(page.getByRole('button', { name: /· Pause$/ })).toBeVisible({ timeout: 120_000 })
  await expect(page.locator('[data-gameplay-blocked]')).toHaveCount(0)
  await expect(page.locator('[data-gameplay-input]')).toBeAttached()
  await expect(page.locator('canvas')).toHaveCount(1)
  await expect(page.getByRole('heading', { name: 'Game paused' })).toHaveCount(0)
}

async function pause(page: Page) {
  await page.getByRole('button', { name: /· Pause$/ }).click()
  await expect(page.getByRole('heading', { name: 'Game paused' })).toBeVisible()
  await expect(page.locator('[data-gameplay-input]')).toHaveCount(0)
}

async function useLowResolution(page: Page) {
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Video', exact: true }).click()
  await page.getByRole('button', { name: 'Increase Render resolution' }).click()
  await expect(page.getByRole('spinbutton', { name: 'Render resolution' })).toHaveAttribute(
    'aria-valuetext',
    '50%',
  )
  await page.getByRole('switch', { name: 'Ultra-light mode' }).click()
  await page.getByRole('link', { name: 'Main menu', exact: true }).click()
  await page.getByRole('link', { name: 'Play', exact: true }).click()
}

test('free play starts automatically, preserves its canvas while paused and pauses on blur', async ({
  page,
}) => {
  test.setTimeout(180_000)
  await page.addInitScript(() => {
    const state = window as TrajectoryTestWindow
    const sample = { maxSpeed: 0, maxCarSpeed: 0, maxNativeStepTicks: 0 }
    state.trajectoryTest = sample
    state.__AIRDOJO_BENCHMARK__ = {
      onBallTick: ({ velocity }) => {
        sample.maxSpeed = Math.max(sample.maxSpeed, Math.hypot(...velocity))
      },
      onCarTick: ({ velocity }) => {
        sample.maxCarSpeed = Math.max(sample.maxCarSpeed, Math.hypot(...velocity))
      },
      onNativeStep: (_ms, ticks) => {
        sample.maxNativeStepTicks = Math.max(sample.maxNativeStepTicks, ticks)
      },
    }
  })
  await page.goto('/play')
  await page.getByRole('link', { name: 'Arena', exact: true }).click()
  await page.getByRole('link', { name: 'Free Play' }).click()
  await ready(page)
  const canvas = await page.locator('canvas').elementHandle()
  await pause(page)
  await expect(page.getByText(/^\d+ FPS$/)).toHaveCount(0)
  const trajectory = page.getByRole('switch', { name: 'Ball trajectory' })
  await expect(trajectory).toHaveAttribute('aria-checked', 'false')
  await trajectory.click()
  await expect(trajectory).toHaveAttribute('aria-checked', 'true')
  const vehicleForecast = page.getByRole('group', { name: 'Vehicle trajectory' })
  const compare = vehicleForecast.getByRole('button', { name: 'Comparison', exact: true })
  const off = vehicleForecast.getByRole('button', { name: 'Off', exact: true })
  await expect(off).toHaveAttribute('aria-pressed', 'true')
  await compare.click()
  await expect(compare).toHaveAttribute('aria-pressed', 'true')
  const shot = page.getByRole('switch', { name: 'Shot prediction' })
  await expect(shot).toHaveAttribute('aria-checked', 'false')
  await shot.click()
  await expect(shot).toHaveAttribute('aria-checked', 'true')
  const interception = page.getByRole('switch', { name: 'Interception prediction' })
  await expect(interception).toHaveAttribute('aria-checked', 'false')
  await interception.click()
  await expect(interception).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const panel = page.locator('[data-pause-settings] .game-settings-content')
  await expect(panel).toBeVisible()
  await expect(panel).toHaveCSS('border-top-style', 'solid')

  await expect
    .poll(async () => {
      const width = await panel.evaluate((element) => getComputedStyle(element).borderTopWidth)

      return parseFloat(width)
    })
    .toBeGreaterThan(0)
  await expect(panel).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await page.getByRole('button', { name: 'Back to pause menu' }).click()
  await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Resume', exact: true }).focus()
  await page.keyboard.press('Enter')
  await ready(page)
  expect(await canvas?.evaluate((node) => node.isConnected)).toBe(true)
  await expect(page.getByLabel('Interception forecast')).toHaveText(
    /No contact within 2 s|Contact in/,
    { timeout: 15_000 },
  )
  await expect(page.getByLabel('Shot forecast')).toHaveText('No Goal within 2 s')
  await page.getByRole('button', { name: /Launch Ball/ }).click()
  await expect
    .poll(
      () => page.evaluate(() => (window as TrajectoryTestWindow).trajectoryTest?.maxSpeed ?? 0),
      { timeout: 15_000 },
    )
    .toBeGreaterThan(5)
  await page.keyboard.down('w')
  try {
    await expect
      .poll(
        () =>
          page.evaluate(() => (window as TrajectoryTestWindow).trajectoryTest?.maxCarSpeed ?? 0),
        { timeout: 15_000 },
      )
      .toBeGreaterThan(5)
  } finally {
    await page.keyboard.up('w')
  }
  // 4-tick forecast batches must never enter live native-step telemetry.
  expect(
    await page.evaluate(() => (window as TrajectoryTestWindow).trajectoryTest?.maxNativeStepTicks),
  ).toBe(1)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(page.getByRole('heading', { name: 'Game paused' })).toBeVisible()
  await expect(trajectory).toHaveAttribute('aria-checked', 'true')
  await trajectory.click()
  await expect(trajectory).toHaveAttribute('aria-checked', 'false')
  await expect(compare).toHaveAttribute('aria-pressed', 'true')
  await vehicleForecast.getByRole('button', { name: 'Passive', exact: true }).click()
  await expect(
    vehicleForecast.getByRole('button', { name: 'Passive', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await vehicleForecast.getByRole('button', { name: 'Current input', exact: true }).click()
  await expect(
    vehicleForecast.getByRole('button', { name: 'Current input', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(interception).toHaveAttribute('aria-checked', 'true')
  await interception.click()
  await expect(interception).toHaveAttribute('aria-checked', 'false')
  await off.click()
  await expect(off).toHaveAttribute('aria-pressed', 'true')
  await expect(shot).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await ready(page)
  await expect(page.getByLabel('Shot forecast')).toContainText('Goal')
  await expect(page.getByLabel('Interception forecast')).toHaveCount(0)
  await pause(page)
  await shot.click()
  await expect(shot).toHaveAttribute('aria-checked', 'false')
  await page.getByRole('link', { name: 'Exit to main menu' }).click()
  await expect(page.getByRole('heading', { name: 'AirDojo' })).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
})

test('all nine training modes mount and release their gameplay canvas', async ({ page }) => {
  test.setTimeout(480_000)
  await useLowResolution(page)
  for (const [label, hud] of [
    ['Free Play', 'Arena free play'],
    ['Spatial Movement', 'Spatial movement'],
    ['Dodge Direction', 'Dodge direction'],
    ['Half Flip', 'Half flip'],
    ['Speed Flip', 'Speed flip'],
    ['Diagonal Flip', 'Diagonal flip'],
    ['Kickoff', 'Kickoff'],
    ['Air Roll', 'Air roll'],
    ['Rings Maps', 'Rings maps'],
  ] as const) {
    await test.step(label, async () => {
      if (label === 'Free Play' || label === 'Kickoff')
        await page.getByRole('link', { name: 'Arena', exact: true }).click()
      await page.getByRole('link', { name: label, exact: true }).click()
      if (label === 'Rings Maps') {
        await page.getByRole('link', { name: /Start training/ }).click()
      }
      await ready(page)
      await expect(page.locator('.game-hud-mode')).toContainText(hud)
      await pause(page)
      await page.getByRole('link', { name: 'Change mode' }).click()
      await expect(page.getByRole('heading', { name: 'Select training' })).toBeVisible()
      await expect(page.locator('canvas')).toHaveCount(0)
    })
  }
  await page.getByRole('link', { name: 'Rings Maps' }).click()
  await page.getByRole('link', { name: /Procedural courses/ }).click()
  await ready(page)
  await expect(page.locator('.game-hud-mode')).toContainText('Rings maps')
})

test('Garage changes vehicle and finish and keeps the selected loadout after reload', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('/garage')
  await expect(page.getByRole('heading', { name: 'Garage', exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Ryvex/ }).click()
  const colors = page.getByRole('group', { name: 'Standard colors' })
  const choice = colors.getByRole('button').first()
  await choice.click()
  const name = await choice.getAttribute('aria-label')
  await expect(choice).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('canvas')).toHaveCount(1)
  await page.reload()
  await expect(page.getByRole('button', { name: /Ryvex/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(colors.getByRole('button', { name: name! })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('canvas')).toHaveCount(1)
  await page.getByRole('link', { name: 'Main menu', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'AirDojo' })).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
})
