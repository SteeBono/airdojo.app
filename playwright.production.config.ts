import { defineConfig } from '@playwright/test'
import development from './playwright.config'

export default defineConfig({
  ...development,
  testIgnore: [],
  testMatch: '**/*.prod.spec.ts',
  use: {
    ...development.use,
    baseURL: 'http://localhost:4173',
    serviceWorkers: 'allow',
  },
  webServer: {
    command: 'npm run preview -- --host localhost --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
