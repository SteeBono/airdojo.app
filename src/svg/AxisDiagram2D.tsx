import { useId } from 'react'
import { getLocalAxes } from '@/engine/orientation'
import type { Orientation } from '@/engine/types'

interface AxisDiagram2DProps {
  orientation: Orientation
  size?: number
}

function endpoint(
  cx: number,
  cy: number,
  dx: number,
  dy: number,
  length: number,
): { x2: number; y2: number } {
  return { x2: cx + dx * length, y2: cy + dy * length }
}

export function AxisDiagram2D({ orientation, size = 160 }: AxisDiagram2DProps) {
  const uid = useId()
  const { up, right } = getLocalAxes(orientation)
  const cx = size / 2
  const cy = size / 2
  const len = size * 0.38

  const worldUp = endpoint(cx, cy, 0, -1, len)
  const worldRight = endpoint(cx, cy, 1, 0, len)
  const localUp = endpoint(cx, cy, up.x, -up.y, len)
  const localRight = endpoint(cx, cy, right.x, -right.y, len)

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="Local and world coordinate axes"
    >
      <defs>
        <marker id={`${uid}-up`} markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 Z" fill="#22c55e" />
        </marker>
        <marker
          id={`${uid}-right`}
          markerWidth="6"
          markerHeight="6"
          refX="3"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L6,3 L0,6 Z" fill="#ef4444" />
        </marker>
      </defs>
      <line
        x1={cx}
        y1={cy}
        x2={worldUp.x2}
        y2={worldUp.y2}
        className="stroke-neutral-300"
        strokeWidth={1.5}
        strokeDasharray="3 3"
      />
      <line
        x1={cx}
        y1={cy}
        x2={worldRight.x2}
        y2={worldRight.y2}
        className="stroke-neutral-300"
        strokeWidth={1.5}
        strokeDasharray="3 3"
      />
      <line
        x1={cx}
        y1={cy}
        x2={localUp.x2}
        y2={localUp.y2}
        stroke="#22c55e"
        strokeWidth={2}
        markerEnd={`url(#${uid}-up)`}
      />
      <line
        x1={cx}
        y1={cy}
        x2={localRight.x2}
        y2={localRight.y2}
        stroke="#ef4444"
        strokeWidth={2}
        markerEnd={`url(#${uid}-right)`}
      />
    </svg>
  )
}
