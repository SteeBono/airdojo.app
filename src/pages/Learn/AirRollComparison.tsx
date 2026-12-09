import { useId } from 'react'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import { VehicleSilhouette2D } from '@/svg/VehicleSilhouette2D'

interface CurvedRotationArrowProps {
  clockwise: boolean
  size?: number
}

function CurvedRotationArrow({ clockwise, size = 160 }: CurvedRotationArrowProps) {
  const uid = useId()
  const markerId = `${uid}-${clockwise ? 'cw' : 'ccw'}`
  const r = size / 2 - 18
  const cx = size / 2
  const cy = size / 2
  const startDeg = clockwise ? -100 : 100
  const endDeg = clockwise ? 100 : -100
  const toRad = (d: number) => (d * Math.PI) / 180
  const x0 = cx + r * Math.sin(toRad(startDeg))
  const y0 = cy - r * Math.cos(toRad(startDeg))
  const x1 = cx + r * Math.sin(toRad(endDeg))
  const y1 = cy - r * Math.cos(toRad(endDeg))
  const sweep = clockwise ? 1 : 0

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="pointer-events-none absolute inset-0"
      aria-hidden="true"
    >
      <defs>
        <marker id={markerId} markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto">
          <path d="M0,0 L8,4 L0,8 Z" className="fill-amber-500" />
        </marker>
      </defs>
      <path
        d={`M ${x0} ${y0} A ${r} ${r} 0 1 ${sweep} ${x1} ${y1}`}
        className="fill-none stroke-amber-500"
        strokeWidth={3}
        markerEnd={`url(#${markerId})`}
      />
    </svg>
  )
}

export function AirRollComparison() {
  return (
    <div className="grid grid-cols-2 gap-6">
      {(
        [
          { label: 'Air Roll Left', clockwise: false },
          { label: 'Air Roll Right', clockwise: true },
        ] as const
      ).map(({ label, clockwise }) => (
        <div key={label} className="flex flex-col items-center gap-2">
          <div className="relative h-40 w-40">
            <VehicleSilhouette2D orientation={IDENTITY_ORIENTATION} size={160} />
            <CurvedRotationArrow clockwise={clockwise} size={160} />
          </div>
          <span className="text-sm text-neutral-700">{label}</span>
        </div>
      ))}
    </div>
  )
}
