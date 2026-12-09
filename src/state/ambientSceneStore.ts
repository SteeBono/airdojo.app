import { create } from 'zustand'
import type { Orientation, TargetDirection } from '@/engine/types'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { CameraPreset } from '@/three/CameraRig'

interface AmbientSceneState {
  orientation: Orientation
  cameraPreset: CameraPreset
  target: TargetDirection | null
  showWorldAxes: boolean
  showLocalAxes: boolean
  setOrientation: (orientation: Orientation) => void
  setCameraPreset: (preset: CameraPreset) => void
  setTarget: (target: TargetDirection | null) => void
  setShowWorldAxes: (value: boolean) => void
  setShowLocalAxes: (value: boolean) => void
  reset: () => void
}

const DEFAULTS = {
  orientation: IDENTITY_ORIENTATION,
  cameraPreset: 'perspective' as CameraPreset,
  target: null as TargetDirection | null,
  showWorldAxes: false,
  showLocalAxes: false,
}

/**
 * Drives the single ambient 3D scene mounted once in Layout.tsx (it sits
 * under every screen). Most pages never touch this — it just idles at the
 * defaults — but Learn's 3D orientation explorer writes into it directly
 * instead of mounting a second `<Canvas>`, and resets it back to the
 * defaults on unmount so every other screen goes back to the plain idle car.
 */
export const useAmbientSceneStore = create<AmbientSceneState>()((set) => ({
  ...DEFAULTS,
  setOrientation: (orientation) => set({ orientation }),
  setCameraPreset: (cameraPreset) => set({ cameraPreset }),
  setTarget: (target) => set({ target }),
  setShowWorldAxes: (showWorldAxes) => set({ showWorldAxes }),
  setShowLocalAxes: (showLocalAxes) => set({ showLocalAxes }),
  reset: () => set(DEFAULTS),
}))
