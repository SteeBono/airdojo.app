import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CURATED_COURSES } from '@/maps/courses/registry'
import { readCourseRecord } from '@/persistence/courseRecords'
import { GameScreen } from '@/ui/shell/GameScreen'
import { CoursePreview } from './CoursePreview'
import { coursePracticeUrl } from '@/ui/navigation/practiceLinks'

export function RingsPage() {
  const [selectedId, setSelectedId] = useState(CURATED_COURSES[0]!.map.metadata.id)
  const { map, difficulty } =
    CURATED_COURSES.find((course) => course.map.metadata.id === selectedId) ?? CURATED_COURSES[0]!
  const record = readCourseRecord(map)

  return (
    <GameScreen
      eyebrow="Play / Rings maps"
      title="Select course"
      description="Choose a curated route before entering the arena."
    >
      <div className="game-course-browser" data-menu-spatial>
        <div className="game-course-list" role="group" aria-label="Curated courses">
          {CURATED_COURSES.map((course, index) => (
            <button
              key={course.map.metadata.id}
              type="button"
              className="game-choice game-course-choice"
              aria-pressed={selectedId === course.map.metadata.id}
              data-pad-primary={index === 0 ? '' : undefined}
              onClick={() => setSelectedId(course.map.metadata.id)}
            >
              <span className="game-choice-number">{String(index + 1).padStart(2, '0')}</span>
              <span>
                <strong>{course.map.metadata.name}</strong>
                <small>
                  {course.difficulty} · {course.map.checkpoints.length} checkpoints
                </small>
              </span>
            </button>
          ))}
        </div>
        <div className="game-detail-panel">
          <div className="game-art-panel">
            <CoursePreview map={map} />
            <span className="game-art-tag">Course schematic</span>
          </div>
          <div className="game-detail-content">
            <p className="game-eyebrow">{difficulty}</p>
            <h2>{map.metadata.name}</h2>
            <p>{map.metadata.description ?? 'Navigate the checkpoints in order.'}</p>
            <dl className="game-metrics">
              <div>
                <dt>Checkpoints</dt>
                <dd>{map.checkpoints.length}</dd>
              </div>
              <div>
                <dt>Best local time</dt>
                <dd>{record ? `${record.elapsedSec.toFixed(2)} s` : 'Not set'}</dd>
              </div>
              <div>
                <dt>Falls in best run</dt>
                <dd>{record ? record.fallCount : '—'}</dd>
              </div>
            </dl>
            <Link className="game-launch-button" to={coursePracticeUrl(map.metadata.id)}>
              Start training <span aria-hidden="true">›</span>
            </Link>
            <p className="game-detail-note">
              Best times use the in-game timer, including runs with different practice settings.
            </p>
          </div>
        </div>
        <Link
          className="game-choice game-procedural-link"
          to="/practice?mode=rings&source=procedural"
        >
          <span>
            <strong>Procedural courses</strong>
            <small>Configure a seed, difficulty and ring count in the training menu.</small>
          </span>
          <span aria-hidden="true">›</span>
        </Link>
      </div>
    </GameScreen>
  )
}
