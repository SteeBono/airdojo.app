export interface BoostAudioProfile {
  id: string
  name: string
  basePath: string
  volume: number
  loop: string
  start?: string
  end?: string
}

export const standardBoostProfile: BoostAudioProfile = {
  id: 'standard',
  name: 'Standard Boost',
  basePath: '/audio/boosts/standard',
  volume: 0.7,
  loop: 'boost_loop.wav',
  start: 'boost_start.wav',
  end: 'boost_end.wav',
}
