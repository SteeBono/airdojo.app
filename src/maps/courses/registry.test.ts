import { describe, expect, it } from 'vitest'
import { checkCourseFeasibility } from '../feasibility'
import { CURATED_COURSES } from './registry'

describe('curated courses', () => {
  it('has seven distinct fixed courses', () => {
    expect(CURATED_COURSES).toHaveLength(7)
    expect(
      new Set(CURATED_COURSES.map(({ map }) => map.metadata.id)).size,
    ).toBe(7)
  })
  for (const { map } of CURATED_COURSES) {
    it(`${map.metadata.name} passes the existing feasibility check`, () => {
      expect(map.generation).toBeUndefined()
      expect(checkCourseFeasibility(map).issues).toEqual([])
    })
  }
})
