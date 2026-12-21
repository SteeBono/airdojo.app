import { defineConfig } from '@playwright/test'
import baseline from './playwright.benchmark.config'

export default defineConfig({
  ...baseline,
  testMatch: '**/trainingAssists.spec.ts',
  outputDir: 'test-results/benchmark-assists',
})
