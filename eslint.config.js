import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist',
    'native/**',
    'src/physics/wasm/rocketSim.mjs',
    'src/physics/wasm/rocketSim.d.ts',
  ]),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    files: ['**/*.test.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { args: 'all', argsIgnorePattern: '^_' }],
    },
  },
  {
    files: [
      'src/three/BoostEffect.tsx',
      'src/three/ChaseCamera.tsx',
      'src/three/PerformanceMonitor.tsx',
      'src/three/VehicleModelGltf.tsx',
    ],
    rules: {
      // Three.js resources require imperative updates.
      'react-hooks/immutability': 'off',
    },
  },
])
