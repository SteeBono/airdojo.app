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
      'src/three/BoostPadRenderer.tsx',
      'src/three/ScheduledFloorMaterial.tsx',
      'src/three/arena/ArenaBallImpactEffects.tsx',
      'src/three/arena/ArenaCarSurfaceEffects.tsx',
      'src/three/arena/BallTrajectoryPrediction.tsx',
      'src/three/arena/VehicleTrajectoryPrediction.tsx',
      'src/three/arena/ArenaProjectedBallMarker.tsx',
      'src/three/effects/BallSpeedTrailEffect.tsx',
      'src/three/effects/BoostFlameEffect.tsx',
      'src/three/effects/VehicleActionEffects.tsx',
      'src/three/effects/VehicleLandingEffects.tsx',
      'src/three/effects/VehicleSpeedEffects.tsx',
    ],
    rules: {
      // Three.js resources require imperative updates.
      'react-hooks/immutability': 'off',
    },
  },
  {
    // These modules bridge stable mutable native runtime/controller objects to R3F.
    // Keep their existing lifecycle contract; ordinary React components retain ref checks.
    files: [
      'src/vehicle/PhysicsBall.tsx',
      'src/vehicle/PhysicsVehicle.tsx',
      'src/vehicle/PhysicsWorld.ts',
    ],
    rules: { 'react-hooks/refs': 'off' },
  },
  {
    // The router module exports a router instance, not a component refresh boundary.
    files: ['src/routes.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    // Explicit shared configuration/preload exports used by the runtime and tests.
    files: ['src/startup/ModelWarmup.tsx'],
    rules: {
      'react-refresh/only-export-components': [
        'error',
        { allowConstantExport: true, allowExportNames: ['startModelWarmup'] },
      ],
    },
  },
  {
    files: ['src/three/BoostPadRenderer.tsx'],
    rules: {
      'react-refresh/only-export-components': [
        'error',
        { allowConstantExport: true, allowExportNames: ['PAD_GLOW'] },
      ],
    },
  },
  {
    files: ['src/three/SkyDome.tsx'],
    rules: {
      'react-refresh/only-export-components': [
        'error',
        { allowConstantExport: true, allowExportNames: ['DEFAULT_SKY_COLORS'] },
      ],
    },
  },
  {
    files: ['src/three/VehicleModelGltf.tsx'],
    rules: {
      'react-refresh/only-export-components': [
        'error',
        { allowConstantExport: true, allowExportNames: ['GLTF_VEHICLE_CONFIG'] },
      ],
    },
  },
])
