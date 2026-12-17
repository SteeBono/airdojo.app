import { expect, test } from '@playwright/test'

test('production downloads one asset pack and opens previously unused gameplay offline', async ({
  page,
  context,
}) => {
  test.setTimeout(360_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  const home = page.getByRole('heading', {
    name: 'AirDojo',
    exact: true,
  })
  await expect(home).toBeVisible({ timeout: 180_000 })
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
      message: 'Waiting for the Service Worker to control the page',
      timeout: 180_000,
    })
    .toBe(true)
  const cache = await page.evaluate(async () => {
    const response = await fetch('/airdojo-assets.json')
    if (!response.ok) throw new Error('Production asset manifest missing')
    const manifest = (await response.json()) as {
      version: string
      files: { url: string; bytes: number }[]
    }
    const storage = await caches.open(`airdojo-game-${manifest.version}`)
    const entries = new Set((await storage.keys()).map((key) => new URL(key.url).pathname))
    const packs = manifest.files.filter((file) => /^\/airdojo\.[a-f0-9]{20}\.data$/.test(file.url))
    const pack = packs[0]
    const packResponse = pack ? await storage.match(pack.url) : undefined
    return {
      controlled: !!navigator.serviceWorker.controller,
      packs: packs.length,
      packBytes: pack?.bytes,
      storedBytes: packResponse ? (await packResponse.blob()).size : 0,
      missing: manifest.files.filter((file) => !entries.has(file.url)).map((file) => file.url),
      loose: manifest.files.filter((file) => /^\/(models|audio|environment)\//.test(file.url)),
      hasWasm: entries.has('/assets/wasm/rocketSim.wasm'),
    }
  })
  expect(cache.controlled).toBe(true)
  expect(cache.packs).toBe(1)
  expect(cache.packBytes).toBeGreaterThan(0)
  expect(cache.storedBytes).toBe(cache.packBytes)
  expect(cache.missing).toEqual([])
  expect(cache.loose).toEqual([])
  expect(cache.hasWasm).toBe(true)

  await context.setOffline(true)
  try {
    await page.reload()
    await expect(home).toBeVisible({ timeout: 120_000 })
    // These pages and their lazy chunks have never been opened while online.
    await page.getByRole('link', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Video', exact: true }).click()
    await page.getByRole('button', { name: 'Increase Render resolution' }).click()
    await page.getByRole('switch', { name: 'Ultra-light mode' }).click()
    await page.getByRole('link', { name: 'Main menu', exact: true }).click()
    await page.getByRole('link', { name: 'Garage', exact: true }).click()
    await expect(page.locator('canvas')).toHaveCount(1)
    await expect(page.getByText('3D preview unavailable.', { exact: false })).toHaveCount(0)
    await page.getByRole('link', { name: 'Main menu', exact: true }).click()
    await page.getByRole('link', { name: 'Play', exact: true }).click()
    await page.getByRole('link', { name: 'Free Play', exact: true }).click()
    await expect(page.getByRole('button', { name: /· Pause$/ })).toBeVisible({ timeout: 120_000 })
    await expect(page.locator('[data-gameplay-input]')).toBeAttached()
    await expect(page.locator('canvas')).toHaveCount(1)
    await page.getByRole('button', { name: /· Pause$/ }).click()
    await page.getByRole('link', { name: 'Change mode' }).click()
    await page.getByRole('link', { name: 'Rings Maps', exact: true }).click()
    await page.getByRole('link', { name: /Start training/ }).click()
    await expect(page.getByRole('button', { name: /· Pause$/ })).toBeVisible({ timeout: 120_000 })
    await expect(page.locator('.game-hud-mode')).toContainText('Rings maps')
    expect(errors).toEqual([])
  } finally {
    await context.setOffline(false)
  }
})
