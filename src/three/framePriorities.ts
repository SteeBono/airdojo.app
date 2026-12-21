// Frame callbacks run in ascending priority order. Only the offscreen, presentation, statistics and adaptive tiers
// use positive priorities; RenderFrameLimiter owns the final render.

export const FRAME_PRIORITIES = {
  FRAME_PLAN: -100,
  INPUT: -30,
  PHYSICS: -20,
  VEHICLE: -10,
  CAMERA: -5,
  AUDIO_LISTENER: -0.5, // after chase camera and OrbitControls (-1), before effects
  CAR_PREDICTIONS: -0.25, // schedule the two expensive forecasts before ball-only effects
  EFFECTS: 0,
  OFFSCREEN: 0.5,
  RENDER: 1,
  STATS: 2,
  ADAPTIVE: 3,
} as const
