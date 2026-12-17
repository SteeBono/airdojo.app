import type { NativeMapDefinitionV1 } from '@/maps/types'
import { projectCourse } from './courseProjection'

export function CoursePreview({ map }: { map: NativeMapDefinitionV1 }) {
  const points = projectCourse(map)
  const path = points.map(({ x, y }) => `${x},${y}`).join(' ')
  return (
    <svg viewBox="0 0 480 220" className="game-course-art" aria-hidden="true">
      <g stroke="#34536d" strokeWidth=".65" opacity=".48">
        {Array.from({ length: 14 }, (_, index) => (
          <path key={index} d={`M${index * 40 - 150} 220 L${index * 40 + 110} 0`} />
        ))}
        {Array.from({ length: 7 }, (_, index) => (
          <path key={index} d={`M0 ${index * 40}H480`} />
        ))}
      </g>
      <polyline
        points={path}
        fill="none"
        stroke="#38bdf8"
        strokeWidth="2"
        strokeDasharray="5 5"
        opacity=".8"
      />
      {points.map(({ x, y, order, banked }, index) => (
        <g key={order} transform={`translate(${x} ${y}) rotate(-22)`}>
          <ellipse
            rx="7"
            ry="13"
            fill="#091525"
            stroke={banked ? '#fb923c' : '#7dd3fc'}
            strokeWidth={index === 0 ? 3 : 1.5}
          />
          {(index === 0 || index === points.length - 1) && <circle r="2.5" fill="#f8fafc" />}
        </g>
      ))}
      <text x="16" y="207" fill="#a4b5cb" fontSize="10" fontFamily="monospace">
        CHECKPOINT LAYOUT / {String(points.length).padStart(2, '0')}
      </text>
    </svg>
  )
}
