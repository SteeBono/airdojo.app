import { describe, expect, it } from 'vitest'
import { CURATED_COURSES, findCuratedCourse } from '@/maps/courses/registry'
import { coursePracticeUrl } from '@/ui/navigation/practiceLinks'
import { projectCourse } from './courseProjection'

describe('course selection', () => {
  it('round-trips every curated course ID through its Practice link', () => {
    for (const course of CURATED_COURSES) {
      const url = new URL(coursePracticeUrl(course.map.metadata.id), 'https://airdojo.app')
      expect(url.pathname).toBe('/practice')
      expect(url.searchParams.get('mode')).toBe('rings')
      expect(findCuratedCourse(url.searchParams.get('course'))).toBe(course)
    }
  })
  it('rejects missing and unknown course IDs', () => {
    expect(findCuratedCourse(null)).toBeUndefined()
    expect(findCuratedCourse('removed-course')).toBeUndefined()
  })
  it('fits every real checkpoint into the schematic in course order', () => {
    for (const { map } of CURATED_COURSES) {
      const points = projectCourse(map)
      expect(points.map(({ order }) => order)).toEqual(
        map.checkpoints.map(({ order }) => order).sort((a, b) => a - b),
      )
      for (const point of points) {
        expect(point.x).toBeGreaterThanOrEqual(29.99)
        expect(point.x).toBeLessThanOrEqual(450.01)
        expect(point.y).toBeGreaterThanOrEqual(29.99)
        expect(point.y).toBeLessThanOrEqual(190.01)
      }
    }
  })
})
