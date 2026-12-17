import { defineConfig } from '@playwright/test'
import baseline from './playwright.benchmark.config'

export default defineConfig({
  ...baseline,
  testMatch: '**/phase2.spec.ts',
  timeout: 1_200_000,
  outputDir: 'test-results/benchmark-phase2',
  use: { ...baseline.use, baseURL: 'http://localhost:4175' },
  webServer: {
    command: 'npm run preview -- --host localhost --port 4175 --strictPort',
    url: 'http://localhost:4175',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
