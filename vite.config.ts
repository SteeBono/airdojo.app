/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { cpSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { assertMigratedAssets, writeAssetPack } from './scripts/assets/build.ts'
import { createAssetDevMiddleware } from './scripts/assets/devMiddleware.ts'
import { writeOfflineBuild } from './scripts/offline/build.ts'

let projectRoot = process.cwd()
let outputDirectory = resolve(projectRoot, 'dist')

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'airdojo-source-assets',
      configResolved(config) {
        projectRoot = config.root
        outputDirectory = resolve(config.root, config.build.outDir)
        if (config.publicDir) assertMigratedAssets(config.publicDir)
      },
      configureServer(server) {
        server.middlewares.use(createAssetDevMiddleware(resolve(server.config.root, 'assets-src')))
      },
    },
    {
      name: 'airdojo-production-assets',
      apply: 'build',
      closeBundle() {
        assertMigratedAssets(outputDirectory)
        const destination = resolve(outputDirectory, 'assets/wasm')

        mkdirSync(destination, { recursive: true })

        for (const file of ['rocketSim.mjs', 'rocketSim.wasm']) {
          cpSync(resolve(projectRoot, 'src/physics/wasm', file), resolve(destination, file))
        }

        writeAssetPack(resolve(projectRoot, 'assets-src'), outputDirectory)
        writeOfflineBuild(outputDirectory)
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    allowedHosts: true,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/assets-src/**'] },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/offline/*.test.ts'],
    exclude: ['e2e/**'],
  },
})
