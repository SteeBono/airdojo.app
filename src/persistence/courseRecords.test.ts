import { beforeEach, describe, expect, it } from 'vitest'
import { CURATED_COURSES } from '@/maps/courses/registry'
import { readCourseRecord, saveCourseRecord } from './courseRecords'

const first = CURATED_COURSES[0]!.map
const second = CURATED_COURSES[1]!.map

describe('local course records', () => {
  beforeEach(() => localStorage.clear())
  it('retains the fastest run and its matching fall count', () => {
    expect(readCourseRecord(first)).toBeNull()
    saveCourseRecord(first, { elapsedSec: 42, fallCount: 1 })
    saveCourseRecord(first, { elapsedSec: 50, fallCount: 0 })
    expect(readCourseRecord(first)).toEqual({ elapsedSec: 42, fallCount: 1 })
    saveCourseRecord(first, { elapsedSec: 40, fallCount: 2 })
    saveCourseRecord(first, { elapsedSec: 40, fallCount: 0 })
    expect(readCourseRecord(first)).toEqual({ elapsedSec: 40, fallCount: 0 })
  })
  it('isolates courses and revisions', () => {
    saveCourseRecord(first, { elapsedSec: 42, fallCount: 0 })
    expect(readCourseRecord(second)).toBeNull()
    expect(
      readCourseRecord({ ...first, metadata: { ...first.metadata, description: 'New revision' } }),
    ).toBeNull()
  })
  it('ignores invalid and malformed data', () => {
    saveCourseRecord(first, { elapsedSec: NaN, fallCount: 0 })
    saveCourseRecord(first, { elapsedSec: 42, fallCount: -1 })
    expect(readCourseRecord(first)).toBeNull()
    saveCourseRecord(first, { elapsedSec: 42, fallCount: 0 })
    localStorage.setItem(localStorage.key(0)!, '{bad JSON')
    expect(readCourseRecord(first)).toBeNull()
  })
  it('continues safely if storage is blocked', () => {
    const unavailable = {
      getItem: () => {
        throw Error('blocked')
      },
      setItem: () => {
        throw Error('blocked')
      },
    } as unknown as Storage
    expect(() =>
      saveCourseRecord(first, { elapsedSec: 42, fallCount: 0 }, unavailable),
    ).not.toThrow()
    expect(readCourseRecord(first, unavailable)).toBeNull()
  })
})
