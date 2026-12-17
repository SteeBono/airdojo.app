import { validateNativeMapDefinition } from '../schema'
import type { NativeMapDefinitionV1 } from '../types'
import firstFlight from './first-flight.json'
import slalom from './slalom.json'
import elevation from './elevation.json'
import spiral from './spiral.json'
import airRollMastery from './air-roll-mastery.json'
import precisionNightmare from './precision-nightmare.json'
import lavaRings from './lava-rings.json'

export type CourseDifficulty = 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert'

export interface CuratedCourse {
  map: NativeMapDefinitionV1
  difficulty: CourseDifficulty
}

// Validate once at module scope; stable map identities avoid restarting the physics driver.
export const CURATED_COURSES: readonly CuratedCourse[] = [
  { map: validateNativeMapDefinition(firstFlight), difficulty: 'Beginner' },
  { map: validateNativeMapDefinition(slalom), difficulty: 'Beginner' },
  { map: validateNativeMapDefinition(elevation), difficulty: 'Intermediate' },
  { map: validateNativeMapDefinition(spiral), difficulty: 'Intermediate' },
  { map: validateNativeMapDefinition(airRollMastery), difficulty: 'Advanced' },
  { map: validateNativeMapDefinition(precisionNightmare), difficulty: 'Expert' },
  { map: validateNativeMapDefinition(lavaRings), difficulty: 'Beginner' },
]

export function findCuratedCourse(id: string | null): CuratedCourse | undefined {
  return CURATED_COURSES.find(({ map }) => map.metadata.id === id)
}
