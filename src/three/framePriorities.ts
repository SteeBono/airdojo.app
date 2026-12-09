// Frame callbacks run in ascending priority order. Keep all priorities <= 0 so R3F retains automatic rendering.

export const FRAME_PRIORITIES = {
  INPUT: -30,
  PHYSICS: -20,
  VEHICLE: -10,
  CAMERA: -5,
  AUDIO_LISTENER: -0.5, // after chase camera and OrbitControls (-1), before effects
  EFFECTS: 0,
} as const
