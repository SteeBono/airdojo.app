import { useEffect, useState } from 'react'
import { useAmbientSceneStore } from '@/state/ambientSceneStore'
import { CURRICULUM } from './curriculum'
import { Orientation3DExplorer } from './Orientation3DExplorer'
import { RotationExplorer } from './RotationExplorer'
import { AirRollComparison } from './AirRollComparison'
import { SimpleAirRollSimulator } from './SimpleAirRollSimulator'
import { BrainAndOrientationLesson } from './BrainAndOrientationLesson'

const DEMO_COMPONENTS = {
  'orientation-3d': Orientation3DExplorer,
  'rotation-explorer': RotationExplorer,
  'air-roll-comparison': AirRollComparison,
  'simple-air-roll': SimpleAirRollSimulator,
  'brain-lesson': BrainAndOrientationLesson,
} as const

export function LearnPage() {
  const [index, setIndex] = useState(0)
  const topic = CURRICULUM[index]!
  const Demo = topic.demo ? DEMO_COMPONENTS[topic.demo] : null
  const usesAmbientScene = topic.demo === 'orientation-3d'
  const ambientCameraPreset = useAmbientSceneStore((s) => s.cameraPreset)
  const showMouseHint = usesAmbientScene && ambientCameraPreset === 'free-orbit'
  const canPrev = index > 0
  const canNext = index < CURRICULUM.length - 1

  const goPrev = () => setIndex((i) => Math.max(0, i - 1))
  const goNext = () => setIndex((i) => Math.min(CURRICULUM.length - 1, i + 1))

  const goToTopic = (value: string) => {
    const parsed = Number(value)
    if (!Number.isFinite(parsed)) return
    setIndex(Math.min(CURRICULUM.length, Math.max(1, Math.round(parsed))) - 1)
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if (e.key === 'ArrowLeft') goPrev()
      if (e.key === 'ArrowRight') goNext()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <div className="pointer-events-none absolute inset-0">
      <div className="pointer-events-auto absolute left-4 top-20 bottom-12 flex w-full max-w-xs flex-col rounded-2xl border border-neutral-200 bg-white/95 shadow-xl shadow-neutral-900/5 sm:left-6 sm:top-24 sm:bottom-12">
        <div data-pad-scroll className="flex-1 overflow-y-auto p-6">
          <p className="text-xs font-medium uppercase tracking-wide text-neutral-400">
            Topic {index + 1} of {CURRICULUM.length}
          </p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">{topic.title}</h2>
          <div className="mt-3 space-y-3 text-sm text-neutral-600">
            {topic.paragraphs.map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-neutral-200 p-4">
          <button
            type="button"
            onClick={goPrev}
            disabled={!canPrev}
            aria-label="Previous topic"
            className="rounded-full border border-neutral-200 px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-100 disabled:opacity-30"
          >
            ‹ Previous
          </button>
          <input
            type="number"
            key={index}
            data-pad-commit
            min={1}
            max={CURRICULUM.length}
            defaultValue={index + 1}
            onBlur={(e) => goToTopic(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            aria-label="Go to topic number"
            className="w-14 shrink-0 rounded-md border border-neutral-300 px-1.5 py-1 text-center text-sm"
          />
          <button
            type="button"
            onClick={goNext}
            disabled={!canNext}
            aria-label="Next topic"
            className="rounded-full border border-neutral-200 px-3 py-1.5 text-sm text-neutral-700 hover:bg-neutral-100 disabled:opacity-30"
          >
            Next ›
          </button>
        </div>
      </div>

      {usesAmbientScene && (
        <div
          data-pad-scroll
          className="pointer-events-auto absolute right-4 top-20 bottom-12 flex w-full max-w-xs flex-col overflow-y-auto rounded-2xl border border-neutral-200 bg-white/95 p-6 shadow-xl shadow-neutral-900/5 sm:right-6 sm:top-24 sm:bottom-12"
        >
          {Demo && <Demo />}
        </div>
      )}

      {!usesAmbientScene && (
        <div className="absolute inset-0 flex items-center justify-center overflow-y-auto px-6 py-6 pt-24 sm:pl-[22rem]">
          <div
            data-pad-scroll
            className="pointer-events-auto max-h-full w-full max-w-4xl overflow-y-auto rounded-3xl border border-neutral-200 bg-white/80 p-6 shadow-xl shadow-neutral-900/5-sm"
          >
            {Demo ? (
              <Demo />
            ) : (
              <div className="flex items-center justify-center py-16">
                <span
                  className="select-none text-9xl font-bold text-neutral-300"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {showMouseHint && (
        <div className="absolute inset-x-0 bottom-12 flex justify-center">
          <div className="pointer-events-auto rounded-full border border-neutral-200 bg-white/90 px-4 py-2 text-sm text-neutral-600 shadow-lg shadow-neutral-900/5">
            Trascina con il mouse per ruotare la telecamera, scorri per avvicinarti o allontanarti.
          </div>
        </div>
      )}
    </div>
  )
}
