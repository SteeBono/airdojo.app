import { defineConfig } from '@playwright/test'
import baseline from './playwright.benchmark.config'

export default defineConfig({
  ...baseline,
  testMatch: '**/memory-leak.spec.ts',
  timeout: 1_200_000,
  outputDir: 'test-results/memory-leak',
  use: { ...baseline.use, baseURL: 'http://localhost:4176' },
  webServer: {
    command: 'npm run preview -- --host localhost --port 4176 --strictPort',
    url: 'http://localhost:4176',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
