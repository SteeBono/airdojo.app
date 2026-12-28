import { expect, test } from '@playwright/test'

test('training assists persist and toggle on keyboard and left stick edges', async ({ page }) => {
  test.setTimeout(180000)
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }))
    const pad = {
      index: 0,
      id: 'Test Controller',
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons,
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
    window.addEventListener('test-assist-stick', (e) => {
      const pressed = (e as CustomEvent<boolean>).detail
      buttons[10] = { pressed, touched: pressed, value: Number(pressed) }
    })
  })
  const pressStick = (value: boolean) =>
    page.evaluate(async (pressed) => {
      window.dispatchEvent(new CustomEvent('test-assist-stick', { detail: pressed }))
      for (let i = 0; i < 4; i++)
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    }, value)
  await page.goto('/settings')
  const tab = page.getByRole('button', { name: 'Training Assists', exact: true })
  await tab.click()
  const master = page.getByRole('switch', { name: 'Show training assists' })
  await expect(master).toHaveAttribute('aria-checked', 'false')
  const shot = page.getByRole('switch', { name: 'Shot prediction' })
  await shot.click()
  await page
    .getByRole('button', { name: 'Increase Vehicle, interception and shot duration' })
    .click()
  await page.getByRole('button', { name: 'Decrease Indicator opacity' }).click()
  await page.getByRole('button', { name: 'Increase Indicator size' }).click()
  await page.reload()
  await tab.click()
  await expect(master).toHaveAttribute('aria-checked', 'true')
  await expect(shot).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('slider', { name: 'Indicator opacity' })).toHaveAttribute(
    'aria-valuetext',
    '95%',
  )
  await expect(page.getByRole('slider', { name: 'Indicator size' })).toHaveAttribute(
    'aria-valuetext',
    '110%',
  )
  await page.goto('/play')
  await page.getByRole('link', { name: 'Arena', exact: true }).click()
  await page.getByRole('link', { name: 'Free Play' }).click()
  const result = page.getByLabel('Shot forecast')
  await expect(result).toHaveText('No Goal within 2.5 s', { timeout: 120000 })
  await page.keyboard.press('p')
  await expect(result).toHaveCount(0)
  await pressStick(true)
  await expect(result).toHaveText('No Goal within 2.5 s')
  await pressStick(true)
  await expect(result).toHaveCount(1)
  await pressStick(false)
  await pressStick(true)
  await expect(result).toHaveCount(0)
  await pressStick(false)
  await page.getByRole('button', { name: /· Pause$/ }).click()
  await expect(master).toHaveAttribute('aria-checked', 'false')
  await expect(shot).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('p')
  await expect(master).toHaveAttribute('aria-checked', 'false')
})
