import { expect, type Page } from '@playwright/test'

export const home = (page: Page) => page.getByRole('heading', { name: 'AirDojo', exact: true })
export const playPause = (page: Page) => page.getByRole('button', { name: /· Pause$/ })

export async function ready(page: Page) {
  await expect(playPause(page)).toBeVisible({ timeout: 120_000 })
  await expect(page.locator('[data-gameplay-blocked]')).toHaveCount(0)
  await expect(page.locator('[data-gameplay-input]')).toBeAttached()
  await expect(page.locator('canvas')).toHaveCount(1)
}

export async function exitGameplay(page: Page) {
  await playPause(page).click()
  await page.getByRole('link', { name: 'Exit to main menu' }).click()
  await expect(home(page)).toBeVisible()
  await expect(page.locator('canvas')).toHaveCount(0)
}

export async function openTraining(page: Page, mode: 'Free Play' | 'Rings Maps') {
  const start = performance.now()
  await page.getByRole('link', { name: 'Play', exact: true }).click()
  if (mode === 'Free Play') await page.getByRole('link', { name: 'Arena', exact: true }).click()
  await page.getByRole('link', { name: mode, exact: true }).click()
  if (mode === 'Rings Maps') await page.getByRole('link', { name: /Start training/ }).click()
  await ready(page)
  return performance.now() - start
}

async function setToggle(page: Page, name: string, value: boolean) {
  const toggle = page.getByRole('switch', { name, exact: true })
  if ((await toggle.getAttribute('aria-checked')) !== String(value)) await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', String(value))
}

async function setStepper(page: Page, name: string, choices: string[], value: string) {
  const field = page.getByRole('spinbutton', { name, exact: true })
  await expect(field).toBeVisible()
  const index = choices.indexOf((await field.getAttribute('aria-valuetext')) ?? '')
  const target = choices.indexOf(value)
  if (index < 0 || target < 0) throw new Error(`Unknown ${name} value`)
  const direction = index < target ? 'Increase' : 'Decrease'
  for (let step = 0; step < Math.abs(index - target); step++) {
    await page.getByRole('button', { name: `${direction} ${name}`, exact: true }).click()
  }
  await expect(field).toHaveAttribute('aria-valuetext', value)
}

export async function configure(
  page: Page,
  ultraLight: boolean,
  adaptive: boolean,
  scale: string,
  fps = 'Unlimited',
) {
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await page.getByRole('button', { name: 'Video', exact: true }).click()
  await setStepper(
    page,
    'FPS limit',
    ['Unlimited', '30 FPS', '60 FPS', '90 FPS', '120 FPS', '144 FPS', '165 FPS', '240 FPS'],
    fps,
  )
  await setStepper(page, 'Render resolution', ['Auto', '50%', '75%', '100%', '150%', '200%'], scale)
  await setStepper(page, 'Environment quality', ['Minimal', 'Standard', 'Enhanced'], 'Enhanced')
  await setToggle(page, 'Ultra-light mode', ultraLight)
  await setToggle(page, 'Adaptive resolution', adaptive)
  await setToggle(page, 'Anti-aliasing', true)
  await setToggle(page, 'Physics interpolation', true)
  await setToggle(page, 'Show FPS counter', true)
  await page.getByRole('link', { name: 'Main menu', exact: true }).click()
  await expect(home(page)).toBeVisible()
}

export async function rendererInfo(page: Page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    // The existing WebGL2 context is already mounted by the application.
    const gl = canvas?.getContext('webgl2')
    if (!gl) return null
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      renderer: String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)),
      vendor: String(gl.getParameter(ext?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR)),
      antialias: gl.getContextAttributes()?.antialias ?? null,
    }
  })
}
