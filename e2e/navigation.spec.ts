import { expect, test } from '@playwright/test'

test('top nav links route to each main section', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'AirDojo' })).toBeVisible()

  for (const [label, heading] of [
    ['Learn', 'Learn'],
    ['Training', 'Training'],
    ['Practice', 'Practice'],
    ['Progress', 'Progress'],
    ['Settings', 'Settings'],
    ['Dev', 'Dev'],
  ] as const) {
    await page.getByRole('link', { name: label }).click()
    await expect(page.getByRole('heading', { name: heading })).toBeVisible()
  }
})

test('theme toggle in Settings switches the document to dark mode', async ({ page }) => {
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
})
