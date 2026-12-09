import { getLocalAxes } from '@/engine/orientation'
import type { Orientation } from '@/engine/types'

interface VehicleSilhouette2DProps {
  orientation: Orientation
  size?: number
}

export function VehicleSilhouette2D({ orientation, size = 160 }: VehicleSilhouette2DProps) {
  const { up } = getLocalAxes(orientation)
  const screenAngleDeg = (Math.atan2(up.x, up.y) * 180) / Math.PI

  const cx = size / 2
  const cy = size / 2
  const scale = size / 120

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="Vehicle viewed from behind"
    >
      <circle
        cx={cx}
        cy={cy}
        r={size * 0.42}
        className="fill-none stroke-neutral-300"
        strokeDasharray="4 4"
        strokeWidth={1}
      />
      <g transform={`translate(${cx} ${cy}) rotate(${screenAngleDeg}) scale(${scale})`}>
        <rect x="-43" y="5" width="19" height="31" rx="5" fill="#252a30" stroke="#737b85" />
        <rect x="24" y="5" width="19" height="31" rx="5" fill="#252a30" stroke="#737b85" />
        <rect x="-36" y="-10" width="72" height="37" rx="7" fill="#36b875" stroke="#208351" />
        <path d="M-29 -10 L-20 -33 H20 L29 -10 Z" fill="#36b875" stroke="#208351" />
        <path d="M-22 -14 L-15 -27 H15 L22 -14 Z" fill="#344954" />
        <rect x="-30" y="0" width="17" height="7" rx="2" fill="#ed5353" />
        <rect x="13" y="0" width="17" height="7" rx="2" fill="#ed5353" />
        <rect x="-10" y="14" width="20" height="8" rx="3" fill="#4b535a" />
      </g>
    </svg>
  )
}
