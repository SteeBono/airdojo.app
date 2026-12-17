import type { NativeMapDefinitionV1 } from '@/maps/types'

export interface CourseRecord {
  elapsedSec: number
  fallCount: number
}

/** Scope records to the actual course definition, not just its display name. */
function recordKey(map: NativeMapDefinitionV1): string {
  let hash = 2166136261
  for (const char of JSON.stringify(map)) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  }
  return `AirDojo-course-record:${map.metadata.id}:${(hash >>> 0).toString(16)}`
}

function isCourseRecord(value: unknown): value is CourseRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<CourseRecord>
  return (
    typeof record.elapsedSec === 'number' &&
    Number.isFinite(record.elapsedSec) &&
    record.elapsedSec > 0 &&
    typeof record.fallCount === 'number' &&
    Number.isInteger(record.fallCount) &&
    record.fallCount >= 0
  )
}

export function readCourseRecord(
  map: NativeMapDefinitionV1,
  storage?: Storage,
): CourseRecord | null {
  if (map.generation) return null
  try {
    const value: unknown = JSON.parse((storage ?? localStorage).getItem(recordKey(map)) ?? 'null')
    return isCourseRecord(value) ? value : null
  } catch {
    return null
  }
}

/** A storage failure must never interrupt a completed run. */
export function saveCourseRecord(
  map: NativeMapDefinitionV1,
  record: CourseRecord,
  storage?: Storage,
): void {
  if (map.generation || !isCourseRecord(record)) return
  try {
    const target = storage ?? localStorage
    const previous = readCourseRecord(map, target)
    if (
      !previous ||
      record.elapsedSec < previous.elapsedSec ||
      (record.elapsedSec === previous.elapsedSec && record.fallCount < previous.fallCount)
    ) {
      target.setItem(recordKey(map), JSON.stringify(record))
    }
  } catch {
    // Private browsing, quota or storage restrictions: training remains available.
  }
}
