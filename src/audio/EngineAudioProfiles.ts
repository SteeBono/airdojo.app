export interface NeutralRevAudioConfig {
  asset: string
  attackStart: number
  /** Optional higher-RPM entry point for a fresh neutral rev. */
  neutralEntryStart?: number
  loopStart: number
  loopEnd: number
  releaseStart: number
  releaseEnd: number
  crossfadeSeconds: number
  volume: number
  pitchPairs?: readonly (readonly [number, number])[]
}

export interface EngineAudioProfile {
  id: string
  name: string
  basePath: string
  idleRPM: number
  maxRPM: number
  shiftRPM: number
  rpmSamples: readonly number[]
  volume: number
  neutralRev?: NeutralRevAudioConfig
  oneShots?: Partial<Record<'overrun' | 'shift' | 'startup', string>>
}

export const sedanProfile: EngineAudioProfile = {
  id: 'sedan-4-cylinder',
  name: 'Sedan 4-cylinder',
  basePath: '/audio/engines/sedan-4-cylinder',

  idleRPM: 850,
  maxRPM: 6460,
  shiftRPM: 6200,

  rpmSamples: [1000, 2370, 3730, 5100, 6460],

  volume: 0.65,

  neutralRev: {
    asset: 'one-shots/neutral-rev.wav',
    attackStart: 0.59,
    neutralEntryStart: 1.2,
    loopStart: 112388 / 44100,
    loopEnd: 134493 / 44100,
    releaseStart: 134493 / 44100,
    releaseEnd: 5.55,
    crossfadeSeconds: 0.08,
    volume: 1,
    pitchPairs: [
      [0.59, 5.5],
      [0.7, 4.68],
      [0.8, 4.29],
      [0.9, 4],
      [1, 3.81],
      [1.2, 3.54],
      [1.4, 3.35],
      [1.6, 3.22],
      [1.8, 3.13],
      [2, 3.06],
      [2.4, 134493 / 44100],
    ],
  },

  oneShots: {
    overrun: 'overrun-pops.wav',
  },
}

export function validateProfile(p: EngineAudioProfile): void {
  const rev = p.neutralRev
  if (
    rev &&
    (!rev.asset ||
      ![
        rev.attackStart,
        rev.loopStart,
        rev.loopEnd,
        rev.releaseStart,
        rev.releaseEnd,
        rev.crossfadeSeconds,
        rev.volume,
      ].every(Number.isFinite) ||
      !(
        rev.attackStart >= 0 &&
        rev.attackStart < rev.loopStart &&
        rev.loopStart < rev.loopEnd &&
        rev.loopEnd <= rev.releaseStart &&
        rev.releaseStart < rev.releaseEnd &&
        rev.crossfadeSeconds > 0 &&
        rev.crossfadeSeconds < rev.releaseEnd - rev.releaseStart &&
        rev.volume >= 0 &&
        rev.volume <= 1
      ))
  )
    throw new Error('Invalid neutral rev profile: ' + p.id)
  if (
    rev?.neutralEntryStart !== undefined &&
    !(
      Number.isFinite(rev.neutralEntryStart) &&
      rev.neutralEntryStart >= rev.attackStart &&
      rev.neutralEntryStart < rev.loopStart
    )
  )
    throw new Error('Invalid neutral rev entry: ' + p.id)
  const ascending = (xs: readonly number[]) =>
    xs.length > 0 &&
    xs.every((x, i) => {
      const previous = xs[i - 1]

      return Number.isFinite(x) && x > 0 && (i === 0 || (previous !== undefined && x > previous))
    })

  const firstRPM = p.rpmSamples[0]
  const lastRPM = p.rpmSamples[p.rpmSamples.length - 1]

  if (
    !ascending(p.rpmSamples) ||
    firstRPM === undefined ||
    lastRPM === undefined ||
    ![p.idleRPM, p.maxRPM, p.shiftRPM, p.volume].every(Number.isFinite) ||
    !(
      p.idleRPM > 0 &&
      p.idleRPM < firstRPM &&
      p.shiftRPM > p.idleRPM &&
      p.shiftRPM <= p.maxRPM &&
      p.maxRPM >= lastRPM
    ) ||
    p.volume < 0 ||
    p.volume > 1
  ) {
    throw new Error('Invalid engine profile: ' + p.id)
  }
}
