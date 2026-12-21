import { DEFAULT_BINDINGS, type LogicalButtonAction } from '@/input/bindings'
import { asRecord } from './settingsValidation'

/** Zustand's previous implicit version was 0. Storage key and preference shape stay unchanged. */
export const SETTINGS_VERSION = 1

const LEGACY_KEYBOARD_DEFAULTS: Record<Exclude<LogicalButtonAction, 'trainingAssists'>, string> = {
  rollLeft: 'q',
  rollRight: 'e',
  powerslide: 'z',
  freeAirRoll: 'z',
  accelerate: 'v',
  boost: 'Shift',
  reverse: 'c',
  jump: ' ',
  reset: 'r',
  respawn: 'b',
  rearView: 'f',
  ballCam: 't',
  ballOnRoof: '1',
  ballInFront: '2',
  ballPass: '3',
  ballLaunch: '4',
}

/** Idempotent, including direct merge() calls and older unversioned snapshots. */
export function migrateLegacySettings(input: unknown): Record<string, unknown> {
  const saved = asRecord(input)
  const bindings = asRecord(saved.bindings)
  const keyboard = asRecord(bindings.keyboardButtons)
  const untouched =
    Object.keys(keyboard).length === Object.keys(LEGACY_KEYBOARD_DEFAULTS).length &&
    Object.entries(LEGACY_KEYBOARD_DEFAULTS).every(([action, key]) => keyboard[action] === key)
  return {
    ...saved,
    vehicleSkin: saved.vehicleSkin ?? saved.vehicleColor,
    ...(untouched
      ? { bindings: { ...bindings, keyboardButtons: { ...DEFAULT_BINDINGS.keyboardButtons } } }
      : {}),
  }
}

export function migrateSettings(input: unknown, version: number): Record<string, unknown> {
  if (version === 0) return migrateLegacySettings(input)
  if (version === SETTINGS_VERSION) return asRecord(input)
  throw new Error(`Unsupported settings version: ${version}`)
}
