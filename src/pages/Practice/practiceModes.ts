export type PracticeMode =
  | 'spatial'
  | 'dodge'
  | 'air-roll'
  | 'native-course'
  | 'half-flip'
  | 'speed-flip'
  | 'diagonal-flip'
  | 'kickoff'
  | 'arena'
export type FlipMode = 'half-flip' | 'speed-flip' | 'diagonal-flip'
export const isFlipMode = (mode: PracticeMode): mode is FlipMode =>
  mode === 'half-flip' || mode === 'speed-flip' || mode === 'diagonal-flip'
