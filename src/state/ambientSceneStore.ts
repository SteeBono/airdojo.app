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

/** State for the final Learn orientation scene. No ambient Canvas is mounted in the menu shell. */
export const useAmbientSceneStore = create<AmbientSceneState>()((set) => ({
  ...DEFAULTS,
  setOrientation: (orientation) => set({ orientation }),
  setCameraPreset: (cameraPreset) => set({ cameraPreset }),
  setTarget: (target) => set({ target }),
  setShowWorldAxes: (showWorldAxes) => set({ showWorldAxes }),
  setShowLocalAxes: (showLocalAxes) => set({ showLocalAxes }),
  reset: () => set(DEFAULTS),
}))
