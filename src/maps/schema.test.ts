import { describe, expect, it } from 'vitest'
import minimalCourse from './__fixtures__/minimal-course.json'
import { NativeMapValidationError, validateNativeMapDefinition } from './schema'

/** Deep-clones the known-good fixture so each test mutates its own independent copy. */
function cloneFixture(): Record<string, unknown> {
  return structuredClone(minimalCourse) as unknown as Record<string, unknown>
}

function getIssues(fn: () => void): readonly string[] {
  try {
    fn()
  } catch (error) {
    expect(error).toBeInstanceOf(NativeMapValidationError)
    return (error as NativeMapValidationError).issues
  }
  throw new Error('expected validateNativeMapDefinition to throw')
}

describe('validateNativeMapDefinition — valid fixture', () => {
  it('accepts the hand-authored minimal two-ring course fixture unchanged', () => {
    const map = validateNativeMapDefinition(minimalCourse)
    expect(map.schemaVersion).toBe(1)
    expect(map.checkpoints).toHaveLength(2)
    expect(map.components).toHaveLength(4)
  })
})

describe('validateNativeMapDefinition — missing required fields', () => {
  it('rejects a map with no metadata.name', () => {
    const malformed = cloneFixture()
    delete (malformed.metadata as Record<string, unknown>).name
    const issues = getIssues(() => validateNativeMapDefinition(malformed))
    expect(issues.some((i) => i.includes('metadata.name'))).toBe(true)
  })

  it('rejects a map missing spawnPoints entirely', () => {
    const malformed = cloneFixture()
    delete malformed.spawnPoints
    const issues = getIssues(() => validateNativeMapDefinition(malformed))
    expect(issues.some((i) => i.startsWith('spawnPoints'))).toBe(true)
  })

  it('reports every issue in one pass, not just the first', () => {
    const malformed = cloneFixture()
    delete (malformed.metadata as Record<string, unknown>).name
    delete malformed.spawnPoints
    const issues = getIssues(() => validateNativeMapDefinition(malformed))
    expect(issues.length).toBeGreaterThanOrEqual(2)
  })
})

describe('validateNativeMapDefinition — schema version', () => {
  it('rejects an unsupported schemaVersion', () => {
    const malformed = cloneFixture()
    malformed.schemaVersion = 2
    const issues = getIssues(() => validateNativeMapDefinition(malformed))
    expect(issues.some((i) => i.startsWith('schemaVersion'))).toBe(true)
  })
})

describe('validateNativeMapDefinition — checkpoint order values', () => {
  it('rejects a checkpoint order below the valid range (must be >= 1)', () => {
    const malformed = cloneFixture()
    const checkpoints = malformed.checkpoints as Array<Record<string, unknown>>
    const first = checkpoints[0]
    if (!first) throw new Error('fixture has no checkpoints')
    first.order = 0
    const issues = getIssues(() => validateNativeMapDefinition(malformed))
    expect(issues.some((i) => i.includes('checkpoints[0].order'))).toBe(true)
  })

  it('rejects duplicate order values across checkpoints', () => {
    const malformed = cloneFixture()
    const checkpoints = malformed.checkpoints as Array<Record<string, unknown>>
    const second = checkpoints[1]
    if (!second) throw new Error('fixture needs at least 2 checkpoints for this test')
    second.order = 1 // duplicates checkpoints[0].order
    const issues = getIssues(() => validateNativeMapDefinition(malformed))
    expect(issues.some((i) => i.includes('duplicate order value'))).toBe(true)
  })

  it('rejects non-contiguous order values (a gap in the sequence)', () => {
    const malformed = cloneFixture()
    const checkpoints = malformed.checkpoints as Array<Record<string, unknown>>
    const second = checkpoints[1]
    if (!second) throw new Error('fixture needs at least 2 checkpoints for this test')
    second.order = 5
    const issues = getIssues(() => validateNativeMapDefinition(malformed))
    expect(issues.some((i) => i.includes('contiguous'))).toBe(true)
  })
})

describe('validateNativeMapDefinition — cross-references', () => {
  it('rejects a checkpoint whose triggerComponentId does not exist', () => {
    const malformed = cloneFixture()
    const checkpoints = malformed.checkpoints as Array<Record<string, unknown>>
    const first = checkpoints[0]
    if (!first) throw new Error('fixture has no checkpoints')
    first.triggerComponentId = 'does-not-exist'
    const issues = getIssues(() => validateNativeMapDefinition(malformed))
    expect(issues.some((i) => i.includes('checkpoints[0].triggerComponentId'))).toBe(true)
  })

  it('rejects a checkpoint whose triggerComponentId references a non-trigger-volume component', () => {
    const malformed = cloneFixture()
    const checkpoints = malformed.checkpoints as Array<Record<string, unknown>>
    const first = checkpoints[0]
    if (!first) throw new Error('fixture has no checkpoints')
    first.triggerComponentId = 'ring-1' // exists, but is a 'ring', not a 'trigger-volume'
    const issues = getIssues(() => validateNativeMapDefinition(malformed))
    expect(issues.some((i) => i.includes("type 'trigger-volume'"))).toBe(true)
  })
})

describe('validateNativeMapDefinition — completion config', () => {
  it('rejects all-checkpoints-within-time completion missing parTimeSec', () => {
    const malformed = cloneFixture()
    malformed.completion = { kind: 'all-checkpoints-within-time' }
    const issues = getIssues(() => validateNativeMapDefinition(malformed))
    expect(issues.some((i) => i.includes('completion.parTimeSec'))).toBe(true)
  })
})

describe('validateNativeMapDefinition — worldBounds (Extended Native Arena Support)', () => {
  it('accepts a map with no worldBounds at all (every pre-existing map, including this fixture)', () => {
    const map = validateNativeMapDefinition(cloneFixture())
    expect(map.settings.worldBounds).toBeUndefined()
  })

  it('accepts a well-formed worldBounds declaration', () => {
    const withBounds = cloneFixture()
    const settings = withBounds.settings as Record<string, unknown>
    settings.worldBounds = {
      useCustomBroadphase: false,
      min: [-30000, -30000, -2000],
      max: [30000, 30000, 8000],
      includeDefaultWalls: false,
      wallExtentX: 30000,
      wallHeight: 8000,
    }
    const map = validateNativeMapDefinition(withBounds)
    expect(map.settings.worldBounds).toEqual(settings.worldBounds)
  })

  it('rejects worldBounds.min that is not strictly less than worldBounds.max on every axis', () => {
    const withBounds = cloneFixture()
    const settings = withBounds.settings as Record<string, unknown>
    settings.worldBounds = {
      useCustomBroadphase: false,
      min: [30000, -30000, -2000],
      max: [30000, 30000, 8000], // X: min == max, invalid
      includeDefaultWalls: false,
      wallExtentX: 30000,
      wallHeight: 8000,
    }
    const issues = getIssues(() => validateNativeMapDefinition(withBounds))
    expect(
      issues.some(
        (i) =>
          i.includes('settings.worldBounds') && i.includes('min must be strictly less than max'),
      ),
    ).toBe(true)
  })

  it('rejects a non-positive wallExtentX/wallHeight', () => {
    const withBounds = cloneFixture()
    const settings = withBounds.settings as Record<string, unknown>
    settings.worldBounds = {
      useCustomBroadphase: true,
      min: [-30000, -30000, -2000],
      max: [30000, 30000, 8000],
      includeDefaultWalls: true,
      wallExtentX: 0,
      wallHeight: -100,
    }
    const issues = getIssues(() => validateNativeMapDefinition(withBounds))
    expect(issues.some((i) => i.includes('worldBounds.wallExtentX'))).toBe(true)
    expect(issues.some((i) => i.includes('worldBounds.wallHeight'))).toBe(true)
  })

  it('rejects a non-boolean useCustomBroadphase/includeDefaultWalls', () => {
    const withBounds = cloneFixture()
    const settings = withBounds.settings as Record<string, unknown>
    settings.worldBounds = {
      useCustomBroadphase: 'false',
      min: [-30000, -30000, -2000],
      max: [30000, 30000, 8000],
      includeDefaultWalls: 1,
      wallExtentX: 30000,
      wallHeight: 8000,
    }
    const issues = getIssues(() => validateNativeMapDefinition(withBounds))
    expect(issues.some((i) => i.includes('worldBounds.useCustomBroadphase'))).toBe(true)
    expect(issues.some((i) => i.includes('worldBounds.includeDefaultWalls'))).toBe(true)
  })
})
