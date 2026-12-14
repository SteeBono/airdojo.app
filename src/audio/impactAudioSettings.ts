export const IMPACT_AUDIO = {
  basePath: '/audio/impacts',
  maxVoices: 8,
  sounds: {
    carBall: {
      file: 'car-ball.wav',
      volume: 0.8,
      minStrength: 25,
      maxStrength: 2500,
    },
    ballSurface: {
      file: 'ball-surface.wav',
      volume: 0.85,
      minStrength: 50,
      maxStrength: 2800,
    },
    carSurface: {
      file: 'car-surface.wav',
      volume: 0.74,
      minStrength: 120,
      maxStrength: 2300,
    },
  },
} as const
export type ImpactSound = keyof typeof IMPACT_AUDIO.sounds
export function impactGain(kind: ImpactSound, strength: number) {
  const s = IMPACT_AUDIO.sounds[kind]
  if (!Number.isFinite(strength) || strength < s.minStrength) return 0
  const t = Math.max(0, Math.min(1, (strength - s.minStrength) / (s.maxStrength - s.minStrength)))
  const minimum = kind === 'ballSurface' ? 0.24 : 0.14
  return s.volume * (minimum + (1 - minimum) * Math.sqrt(t))
}

/** Ball impacts must be audible across more of the arena than a vehicle engine.
 * Distances are rendered Three scene units, not RocketSim uu. */
export const BALL_IMPACT_SPATIAL = {
  refDistance: 24,
  maxDistance: 260,
  rolloffFactor: 0.6,
  audibleFadeStart: 140,
  audibleDistance: 260,
} as const
export function impactDistanceGain(distance: number, fadeStart: number, cutoff: number) {
  if (!Number.isFinite(distance) || distance >= cutoff) return 0
  const t = Math.max(0, Math.min(1, (distance - fadeStart) / (cutoff - fadeStart)))
  return 1 - t * t * (3 - 2 * t)
}
