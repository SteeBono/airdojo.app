// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { DEFAULT_BINDINGS } from '@/input/bindings'
import { createDefaultSettings } from '../settingsDefaults'
import {
  AUDIO_LIMITS,
  CAMERA_LIMITS,
  CONTROL_LIMITS,
  DEADZONE_LIMIT,
  PRACTICE_LIMITS,
} from '../settingsLimits'
import { migrateSettings, SETTINGS_VERSION } from '../settingsMigrations'
import { normalizePreferences, selectSettingsPreferences } from '../settingsPersistence'
import { boundedNumber } from '../settingsValidation'

const numericGroups = {
  controlSettings: CONTROL_LIMITS,
  cameraSettings: CAMERA_LIMITS,
  practiceSettings: PRACTICE_LIMITS,
  audioSettings: AUDIO_LIMITS,
} as const

const defaults = createDefaultSettings()

describe('settings schema', () => {
  for (const [group, limits] of Object.entries(numericGroups)) {
    for (const [key, limit] of Object.entries(limits)) {
      it(`${group}.${key} clamps finite values and keeps valid precision`, () => {
        const read = (value: unknown) => {
          const normalized = normalizePreferences({ [group]: { [key]: value } })
          return Reflect.get(Reflect.get(normalized, group), key)
        }
        expect(read(limit.min - 100)).toBe(limit.min)
        expect(read(limit.max + 100)).toBe(limit.max)
        expect(read(limit.min)).toBe(limit.min)
        expect(read(limit.max)).toBe(limit.max)
        const precise = limit.min + (limit.max - limit.min) * 0.12345
        expect(read(precise)).toBe(precise)
        for (const invalid of [NaN, Infinity, -Infinity, '0', null, [], {}, undefined]) {
          expect(read(invalid)).toBe(Reflect.get(Reflect.get(defaults, group), key))
        }
      })
    }
  }

  it('uses the controller deadzone range for restoration and runtime edits', () => {
    expect(normalizePreferences({ deadzone: 10 }).deadzone).toBe(DEADZONE_LIMIT.max)
    expect(normalizePreferences({ deadzone: -1 }).deadzone).toBe(DEADZONE_LIMIT.min)
    expect(boundedNumber(NaN, 0.23, DEADZONE_LIMIT)).toBe(0.23)
    expect(normalizePreferences({ deadzone: 0.237 }).deadzone).toBe(0.237)
  })

  it('preserves valid complete preferences across a JSON round trip', () => {
    const custom = {
      ...createDefaultSettings(),
      assistLevel: 'none' as const,
      deadzone: 0.23,
      reducedMotion: true,
      vehicleModel: 'ryvex' as const,
      vehicleSkin: 'blue' as const,
      bindings: {
        ...DEFAULT_BINDINGS,
        stick: 'right' as const,
        buttons: { ...DEFAULT_BINDINGS.buttons, jump: 19 },
        keyboardButtons: {
          ...DEFAULT_BINDINGS.keyboardButtons,
          jump: 'Mouse4',
          steerLeft: 'Code:KeyJ',
        },
      },
      cameraSettings: { ...defaults.cameraSettings, angle: -7.25, fov: 105, cameraShake: true },
      controlSettings: {
        ...defaults.controlSettings,
        deadzoneMode: 'axial' as const,
        analogThrottle: false,
      },
      practiceSettings: {
        ...defaults.practiceSettings,
        simulationSpeed: 0.75,
        fallRecoveryMode: 'manual' as const,
      },
      audioSettings: { ...defaults.audioSettings, masterVolume: 0.7, menuVolume: 0.12 },
      videoSettings: {
        ...defaults.videoSettings,
        fpsLimit: 144 as const,
        renderScale: 75 as const,
        adaptiveResolution: true,
        ultraLight: true,
      },
      environmentQuality: 'minimal' as const,
      showHitbox: true,
      showTriggerVolumes: true,
      antialiasing: false,
      physicsInterpolation: false,
    }
    expect(normalizePreferences(JSON.parse(JSON.stringify(custom)))).toEqual(custom)
    expect(normalizePreferences(migrateSettings(custom, 0))).toEqual(custom)
  })

  it('ignores malformed groups, unknown keys, invalid enums and action names', () => {
    const malformed = JSON.parse('{"__proto__":{"polluted":true},"resetToDefaults":null}')
    expect(
      normalizePreferences({
        ...malformed,
        assistLevel: 'unknown',
        environmentQuality: 'ultra',
        physicsInterpolation: 'false',
        vehicleModel: '__proto__',
        vehicleSkin: 'unknown',
        cameraSettings: { fov: 'invalid', removedOption: true },
        audioSettings: [],
        videoSettings: null,
        controlSettings: { deadzoneMode: 'legacy' },
        practiceSettings: { fallRecoveryMode: 'invalid' },
        bindings: {
          stick: 'unknown',
          buttons: { jump: -1, unknown: 2 },
          keyboardButtons: { jump: 'Code:Escape' },
        },
      }),
    ).toEqual(defaults)
    expect(normalizePreferences(null)).toEqual(defaults)
    expect(normalizePreferences([])).toEqual(defaults)
  })

  it('keeps only preferences and allocates independent defaults on reset', () => {
    const first = createDefaultSettings()
    const next = createDefaultSettings()
    first.bindings.buttons.jump = 19
    first.cameraSettings.fov = 90
    expect(next).toEqual(defaults)
    const extended = { ...next, transient: true, resetToDefaults: () => undefined }
    expect(selectSettingsPreferences(extended)).toEqual(next)
    expect(Object.keys(selectSettingsPreferences(extended)).sort()).toEqual(
      Object.keys(defaults).sort(),
    )
  })

  it('migrates the former vehicleColor key and rejects unsupported future versions', () => {
    const saved = { vehicleModel: 'ryvex', vehicleColor: 'blue', antialiasing: false }
    expect(normalizePreferences(migrateSettings(saved, 0))).toMatchObject({
      vehicleModel: 'ryvex',
      vehicleSkin: 'blue',
      antialiasing: false,
    })
    expect(migrateSettings(saved, SETTINGS_VERSION)).toEqual(saved)
    expect(() => migrateSettings(saved, SETTINGS_VERSION + 1)).toThrow(
      'Unsupported settings version',
    )
  })
})
