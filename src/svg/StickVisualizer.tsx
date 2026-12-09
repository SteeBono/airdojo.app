interface StickVisualizerProps {
  x: number
  y: number
  deadzone?: number
  size?: number
  label?: string

  ghost?: { x: number; y: number } | null
}

/**
 * Renders the current analog stick position. Shared by Settings
 * (calibration) and Training (live input + Stick Guidance overlay) — a
 * single component so both always agree on what "the stick" looks like.
 */
export function StickVisualizer({
  x,
  y,
  deadzone = 0,
  size = 120,
  label,
  ghost,
}: StickVisualizerProps) {
  const radius = size / 2
  const padding = 8
  const travel = radius - padding
  const dotX = radius + x * travel
  // SVG y grows downward; our convention is y > 0 = up, so flip for display only.
  const dotY = radius - y * travel
  const ghostX = ghost ? radius + ghost.x * travel : null
  const ghostY = ghost ? radius - ghost.y * travel : null

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label ?? `Stick position x ${x.toFixed(2)}, y ${y.toFixed(2)}`}
    >
      <circle
        cx={radius}
        cy={radius}
        r={travel}
        className="fill-none stroke-neutral-300"
        strokeWidth={1}
      />
      {deadzone > 0 && (
        <circle
          cx={radius}
          cy={radius}
          r={travel * deadzone}
          className="fill-none stroke-neutral-200"
          strokeDasharray="2 3"
          strokeWidth={1}
        />
      )}
      <line
        x1={radius}
        y1={padding}
        x2={radius}
        y2={size - padding}
        className="stroke-neutral-200"
        strokeWidth={1}
      />
      <line
        x1={padding}
        y1={radius}
        x2={size - padding}
        y2={radius}
        className="stroke-neutral-200"
        strokeWidth={1}
      />
      {ghostX != null && ghostY != null && (
        <>
          <line
            x1={radius}
            y1={radius}
            x2={ghostX}
            y2={ghostY}
            className="stroke-amber-500"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <circle
            cx={ghostX}
            cy={ghostY}
            r={7}
            className="fill-none stroke-amber-500"
            strokeWidth={2}
          />
        </>
      )}
      <circle cx={dotX} cy={dotY} r={6} className="fill-neutral-900" />
    </svg>
  )
}
