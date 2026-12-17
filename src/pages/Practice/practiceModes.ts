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

export const PRACTICE_MODE_LABELS: Record<PracticeMode, string> = {
  spatial: 'Spatial movement',
  dodge: 'Dodge direction',
  'air-roll': 'Air roll',
  'native-course': 'Rings maps',
  'half-flip': 'Half flip',
  'speed-flip': 'Speed flip',
  'diagonal-flip': 'Diagonal flip',
  kickoff: 'Kickoff',
  arena: 'Arena free play',
}

const PARAM_TO_MODE: Record<string, PracticeMode> = {
  spatial: 'spatial',
  dodge: 'dodge',
  'half-flip': 'half-flip',
  'speed-flip': 'speed-flip',
  'diagonal-flip': 'diagonal-flip',
  kickoff: 'kickoff',
  arena: 'arena',
  'air-roll': 'air-roll',
  rings: 'native-course',
}

export function readPracticeMode(params: URLSearchParams): PracticeMode {
  if (params.get('mode') === 'flip') {
    const exercise = params.get('exercise')
    return exercise === 'speed-flip' || exercise === 'diagonal-flip' ? exercise : 'half-flip'
  }
  const key = params.get('mode') ?? ''
  return Object.hasOwn(PARAM_TO_MODE, key) ? PARAM_TO_MODE[key]! : 'spatial'
}
