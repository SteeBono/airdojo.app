/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { cpSync, mkdirSync } from 'node:fs'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'copy-rocketsim-wasm',
      apply: 'build',
      closeBundle() {
        const destination = 'dist/assets/wasm'

        mkdirSync(destination, { recursive: true })

        for (const file of ['rocketSim.mjs', 'rocketSim.wasm']) {
          cpSync(
            `src/physics/wasm/${file}`,
            `${destination}/${file}`,
          )
        }
      },
    }
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    allowedHosts: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    exclude: ['e2e/**'],
  },
})
