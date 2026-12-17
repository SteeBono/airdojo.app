import { defineConfig, devices } from '@playwright/test'

// Deliberately separate from CI regressions: timings depend on local hardware.
export default defineConfig({
  testDir: './benchmarks',
  testMatch: '**/*.bench.ts',
  workers: 1,
  retries: 0,
  timeout: 900_000,
  expect: { timeout: 30_000 },
  reporter: 'list',
  outputDir: 'test-results/benchmark',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    baseURL: 'http://localhost:4174',
    serviceWorkers: 'allow',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    headless: false,
    trace: 'off',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  webServer: {
    command: 'npm run preview -- --host localhost --port 4174 --strictPort',
    url: 'http://localhost:4174',
    reuseExistingServer: false,
    timeout: 120_000,
  },
  projects: [{ name: 'chromium-benchmark' }],
})
