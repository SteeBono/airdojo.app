import { lazy, Suspense, useState } from 'react'
import { GameButton } from '@/ui/components/GameButton'
import { useAmbientSceneStore } from '@/state/ambientSceneStore'
import { CURRICULUM } from './curriculum'
import { Orientation3DExplorer } from './Orientation3DExplorer'
import { RotationExplorer } from './RotationExplorer'
import { AirRollComparison } from './AirRollComparison'
import { SimpleAirRollSimulator } from './SimpleAirRollSimulator'
import { BrainAndOrientationLesson } from './BrainAndOrientationLesson'

const OrientationLessonScene = lazy(() =>
  import('./OrientationLessonScene').then((module) => ({ default: module.OrientationLessonScene })),
)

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
  const usesOrientationScene = topic.demo === 'orientation-3d'
  const ambientCameraPreset = useAmbientSceneStore((s) => s.cameraPreset)
  const showMouseHint = usesOrientationScene && ambientCameraPreset === 'free-orbit'
  const canPrev = index > 0
  const canNext = index < CURRICULUM.length - 1

  const goPrev = () => setIndex((i) => Math.max(0, i - 1))
  const goNext = () => setIndex((i) => Math.min(CURRICULUM.length - 1, i + 1))

  const goToTopic = (value: string) => {
    const parsed = Number(value)
    if (!Number.isFinite(parsed)) return
    setIndex(Math.min(CURRICULUM.length, Math.max(1, Math.round(parsed))) - 1)
  }

  return (
    <div className={`game-learn ${usesOrientationScene ? 'game-learn--scene' : ''}`}>
      {usesOrientationScene && (
        <Suspense
          fallback={
            <div className="absolute inset-0 grid place-items-center text-slate-300" role="status">
              Loading 3D demonstration…
            </div>
          }
        >
          <OrientationLessonScene />
        </Suspense>
      )}
      <div className="game-learn-layout" data-menu-spatial>
        <section className="game-learn-lesson game-dark-controls" aria-label="Current lesson">
          <div className="game-learn-copy" data-pad-scroll>
            <p className="game-eyebrow">Main menu / Learn</p>
            <h1 className="game-result-title">Mechanics academy</h1>
            <div
              className="game-lesson-progress"
              aria-label={`Topic ${index + 1} of ${CURRICULUM.length}`}
            >
              <span>
                Topic {index + 1} / {CURRICULUM.length}
              </span>
              <div>
                <i style={{ width: `${((index + 1) / CURRICULUM.length) * 100}%` }} />
              </div>
            </div>
            <h2 className="game-learn-title">{topic.title}</h2>
            <div className="game-learn-paragraphs">
              {topic.paragraphs.map((paragraph, i) => (
                <p key={i}>{paragraph}</p>
              ))}
            </div>
          </div>
          <div className="game-learn-navigation">
            <GameButton onClick={goPrev} disabled={!canPrev} aria-label="Previous topic">
              ‹ Previous
            </GameButton>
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
              className="game-select game-topic-number"
            />
            <GameButton
              variant="primary"
              data-pad-primary
              onClick={goNext}
              disabled={!canNext}
              aria-label="Next topic"
            >
              Next ›
            </GameButton>
          </div>
        </section>
        <section
          className="game-learn-demo game-dark-controls"
          data-pad-scroll
          aria-label="Lesson demonstration"
        >
          {Demo ? (
            <Demo />
          ) : (
            <div className="game-lesson-art" aria-hidden="true">
              <span>LESSON</span>
              <strong>{String(index + 1).padStart(2, '0')}</strong>
              <p>{topic.title}</p>
            </div>
          )}
        </section>
      </div>
      {showMouseHint && <p className="game-learn-mouse-hint">Drag to orbit · Scroll to zoom</p>}
    </div>
  )
}
