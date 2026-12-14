import { useState } from 'react'
import { CURATED_COURSES } from '@/maps/courses/registry'
import type { NativeMapDefinitionV1 } from '@/maps/types'
import { MenuStepper } from '@/components/MenuStepper'

interface CuratedCourseControlsProps {
  activeMapId: string
  onSelect: (map: NativeMapDefinitionV1) => void
}

/** Browsing changes only the preview; Load is the only map-switch action. */
export function CuratedCourseControls({ activeMapId, onSelect }: CuratedCourseControlsProps) {
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      CURATED_COURSES.findIndex(({ map }) => map.metadata.id === activeMapId),
    ),
  )
  // Adjusted during render (not an effect) so an external map load resyncs the preview on the
  // same commit instead of lagging a frame behind.
  const [prevActiveMapId, setPrevActiveMapId] = useState(activeMapId)
  if (activeMapId !== prevActiveMapId) {
    setPrevActiveMapId(activeMapId)
    const active = CURATED_COURSES.findIndex(({ map }) => map.metadata.id === activeMapId)
    if (active >= 0) setIndex(active)
  }
  const { map, difficulty } = CURATED_COURSES[index]!
  return (
    <div className="flex flex-col gap-2">
      <MenuStepper
        label="Course"
        min={0}
        max={CURATED_COURSES.length - 1}
        value={index}
        format={(i) => CURATED_COURSES[i]!.map.metadata.name}
        onChange={setIndex}
        wrap
      />
      <p className="text-center text-xs text-neutral-500">
        {index + 1}/{CURATED_COURSES.length} · {difficulty} · {map.checkpoints.length} rings
        {map.metadata.id === activeMapId ? ' · Loaded' : ''}
      </p>
      <button
        type="button"
        onClick={() => onSelect(map)}
        className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white"
      >
        Load course
      </button>
    </div>
  )
}
