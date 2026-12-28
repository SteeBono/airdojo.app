import { expect, test } from '@playwright/test'

test('main menu and Play are accessible without a 3D canvas', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'AirDojo' })).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  for (const label of ['Play', 'Learn', 'Garage', 'Progress', 'Settings', 'Credits']) {
    await expect(page.getByRole('link', { name: label, exact: true })).toBeVisible()
  }
  await page.getByRole('link', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Select training' })).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Kickoff' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Arena', exact: true }).click()
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(
    page.getByRole('navigation', { name: 'Arena training' }).getByRole('link'),
  ).toHaveCount(12)
  await expect(page.getByRole('link', { name: 'Kickoff' })).toHaveAttribute(
    'href',
    '/practice?mode=kickoff',
  )
  await expect(page.getByRole('link', { name: 'Free Play' })).toHaveAttribute(
    'href',
    '/practice?mode=arena',
  )
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'Select training' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'AirDojo' })).toBeVisible()
})

test('keyboard focus moves through the main menu and confirms the focused destination', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Play', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('link', { name: 'Learn', exact: true })).toBeFocused()
  await page.keyboard.press('s')
  await expect(page.getByRole('link', { name: 'Garage', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Garage' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'AirDojo' })).toBeVisible()
})

test('virtual standard gamepad navigates and requires release on a route change', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    const pad = {
      connected: true,
      id: 'Xbox virtual test controller',
      index: 0,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons,
    }
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
    window.addEventListener('airdojo-test-pad', (event) => {
      const pressed = (event as CustomEvent<number[]>).detail
      buttons.forEach((button, index) => {
        button.pressed = pressed.includes(index)
        button.touched = button.pressed
        button.value = Number(button.pressed)
      })
    })
  })
  const press = (buttons: number[]) =>
    page.evaluate((detail) => {
      window.dispatchEvent(new CustomEvent('airdojo-test-pad', { detail }))
      return new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
    }, buttons)
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Play', exact: true })).toBeFocused()
  await press([])
  await press([13])
  await expect(page.getByRole('link', { name: 'Learn', exact: true })).toBeFocused()
  await press([])
  await press([12])
  await expect(page.getByRole('link', { name: 'Play', exact: true })).toBeFocused()
  await press([])
  await press([0])
  await expect(page.getByRole('heading', { name: 'Select training' })).toBeVisible()
  await press([0])
  await expect(page).toHaveURL(/\/play$/)
  await press([])
  await press([1])
  await expect(page.getByRole('heading', { name: 'AirDojo' })).toBeVisible()
})

test('settings uses the new menu and exposes independent menu volume', async ({ page }) => {
  await page.goto('/settings')
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
  const content = page.locator('.game-settings-content')
  await expect(content).toHaveCSS('border-top-width', '0px')
  await expect(content).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Vehicle', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Practice', exact: true }).click()
  await expect(page.getByRole('slider', { name: 'Simulation speed' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Simulation speed presets' })).toBeVisible()
  await page.getByRole('button', { name: 'Audio', exact: true }).click()
  await expect(page.getByText('Menu sound effects', { exact: false })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'AirDojo' })).toBeVisible()
})

test('document fullscreen stays active when navigating between menus', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'AirDojo' })).toBeVisible()
  test.skip(
    !(await page.evaluate(() => document.fullscreenEnabled)),
    'Fullscreen not supported by this browser',
  )
  await page.getByRole('button', { name: 'Fullscreen', exact: true }).click()
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement === document.documentElement))
    .toBe(true)
  await page.getByRole('link', { name: 'Play', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Select training' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible()
  await page.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBe(null)
})

test('settings keyboard navigation visits each practice row without changing values vertically', async ({
  page,
}) => {
  await page.goto('/settings')
  const practice = page.getByRole('button', { name: 'Practice', exact: true })
  await practice.click()
  await practice.focus()
  const boost = page.getByRole('switch', { name: 'Infinite Boost', exact: true })
  const restore = page.getByRole('switch', { name: 'Restore Boost on Respawn' })
  const respawn = page.getByRole('switch', { name: 'Automatic Respawn on Fall (Spatial)' })
  const recovery = page.getByRole('spinbutton', { name: 'Rings: Fall Recovery', exact: true })
  const delay = page.getByRole('slider', { name: 'Rings: Fall Recovery Delay' })
  const timer = page.getByRole('switch', { name: 'Show Timer' })
  for (const control of [boost, restore, respawn, recovery]) {
    await page.keyboard.press('ArrowDown')
    await expect(control).toBeFocused()
  }
  await expect(recovery).toHaveAttribute('aria-valuetext', 'Ask after falling')
  await page.keyboard.press('ArrowRight')
  await expect(recovery).toHaveAttribute('aria-valuetext', 'Automatic respawn')
  await page.keyboard.press('ArrowDown')
  await expect(delay).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(timer).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(delay).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(recovery).toBeFocused()
  await expect(recovery).toHaveAttribute('aria-valuetext', 'Automatic respawn')
  await page.keyboard.press('ArrowUp')
  await expect(respawn).toBeFocused()
})

test('video settings expose stepper navigation and preserve values across reload', async ({
  page,
}) => {
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Video', exact: true }).click()
  const limit = page.getByRole('spinbutton', { name: 'FPS limit' })
  const resolution = page.getByRole('spinbutton', { name: 'Render resolution' })
  const quality = page.getByRole('spinbutton', { name: 'Environment quality' })
  const adaptive = page.getByRole('switch', { name: 'Adaptive resolution' })
  const ultraLight = page.getByRole('switch', { name: 'Ultra-light mode' })
  await expect(limit).toHaveAttribute('aria-valuetext', 'Unlimited')
  await limit.focus()
  await page.keyboard.press('ArrowRight')
  await expect(limit).toHaveAttribute('aria-valuetext', '30 FPS')
  await page.keyboard.press('ArrowDown')
  await expect(resolution).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(resolution).toHaveAttribute('aria-valuetext', '50%')
  await page.keyboard.press('ArrowDown')
  await expect(adaptive).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(adaptive).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(ultraLight).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(ultraLight).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('ArrowDown')
  await expect(quality).toBeFocused()
  await expect(quality).toHaveAttribute('aria-valuetext', 'Enhanced')
  await page.keyboard.press('ArrowLeft')
  await expect(quality).toHaveAttribute('aria-valuetext', 'Standard')
  await page.reload()
  await page.getByRole('button', { name: 'Video', exact: true }).click()
  await expect(limit).toHaveAttribute('aria-valuetext', '30 FPS')
  await expect(resolution).toHaveAttribute('aria-valuetext', '50%')
  await expect(quality).toHaveAttribute('aria-valuetext', 'Standard')
  await expect(adaptive).toHaveAttribute('aria-checked', 'true')
  await expect(ultraLight).toHaveAttribute('aria-checked', 'true')
})

test('gamepad D-pad reaches every Practice row and adjusts only horizontally', async ({ page }) => {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    const pad = {
      connected: true,
      id: 'Xbox virtual test controller',
      index: 0,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons,
    }
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
    window.addEventListener('airdojo-test-pad', (event) => {
      const pressed = (event as CustomEvent<number[]>).detail
      buttons.forEach((button, index) => {
        button.pressed = pressed.includes(index)
        button.touched = button.pressed
        button.value = Number(button.pressed)
      })
    })
  })
  const press = (buttons: number[]) =>
    page.evaluate((detail) => {
      window.dispatchEvent(new CustomEvent('airdojo-test-pad', { detail }))
      return new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      )
    }, buttons)
  await page.goto('/settings')
  const practice = page.getByRole('button', { name: 'Practice', exact: true })
  await practice.click()
  await practice.focus()
  await press([])
  for (const name of [
    'Infinite Boost',
    'Restore Boost on Respawn',
    'Automatic Respawn on Fall (Spatial)',
  ]) {
    await press([13])
    await expect(page.getByRole('switch', { name, exact: true })).toBeFocused()
    await press([])
  }
  const recovery = page.getByRole('spinbutton', { name: 'Rings: Fall Recovery', exact: true })
  await press([13])
  await expect(recovery).toBeFocused()
  await press([])
  await press([15])
  await expect(recovery).toHaveAttribute('aria-valuetext', 'Automatic respawn')
  await press([])
  await press([13])
  await expect(page.getByRole('slider', { name: 'Rings: Fall Recovery Delay' })).toBeFocused()
  await press([])
  await press([12])
  await expect(recovery).toBeFocused()
  await expect(recovery).toHaveAttribute('aria-valuetext', 'Automatic respawn')
})

test('credits use the shared game screen and support keyboard navigation', async ({ page }) => {
  await page.goto('/credits')
  await expect(page.getByRole('heading', { name: 'Credits', exact: true })).toBeVisible()
  await expect(page.locator('.game-screen .game-credits[data-menu-spatial]')).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
  const repository = page.getByRole('link', { name: 'AirDojo on GitHub' })
  await expect(repository).toBeFocused()
  await expect(repository).toHaveAttribute('href', 'https://github.com/SteeBono/airdojo.app')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('link', { name: 'Developer GitHub' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('heading', { name: 'AirDojo' })).toBeVisible()
})
