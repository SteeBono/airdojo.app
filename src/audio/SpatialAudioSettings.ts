/** Distances are in rendered Three.js scene units, not RocketSim uu. */
export const SPATIAL_AUDIO_SETTINGS = {
  panningModel: 'HRTF',
  distanceModel: 'inverse',
  refDistance: 6,
  maxDistance: 150,
  rolloffFactor: 1.5,
  audibleFadeStart: 60,
  audibleDistance: 100,
  smoothingSeconds: 0.03,
  focusSmoothingSeconds: 0.04,
} as const
