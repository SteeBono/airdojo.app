import { useRef, type PointerEvent } from 'react'

interface RotationDialProps {
  angleDeg: number
  onChange: (angleDeg: number) => void
  size?: number
}

const TICKS_DEG = [0, 45, 90, 135, 180, 225, 270, 315]

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360
}

export function RotationDial({ angleDeg, onChange, size = 140 }: RotationDialProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const radius = size / 2
  const travel = radius - 14

  const angleFromPointer = (clientX: number, clientY: number): number => {
    const svg = svgRef.current
    if (!svg) return angleDeg
    const rect = svg.getBoundingClientRect()
    const x = clientX - (rect.left + radius)
    const y = clientY - (rect.top + radius)
    return normalizeDeg((Math.atan2(x, -y) * 180) / Math.PI)
  }

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    onChange(angleFromPointer(e.clientX, e.clientY))
  }

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (e.buttons === 0) return
    onChange(angleFromPointer(e.clientX, e.clientY))
  }

  const rad = (angleDeg * Math.PI) / 180
  const dotX = radius + Math.sin(rad) * travel
  const dotY = radius - Math.cos(rad) * travel

  return (
    <div className="flex flex-col items-center gap-2">
      <svg
        ref={svgRef}
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        className="cursor-pointer touch-none"
        role="presentation"
      >
        <circle
          cx={radius}
          cy={radius}
          r={travel}
          className="fill-none stroke-neutral-300"
          strokeWidth={1}
        />
        {TICKS_DEG.map((tick) => {
          const tickRad = (tick * Math.PI) / 180
          const x1 = radius + Math.sin(tickRad) * (travel - 4)
          const y1 = radius - Math.cos(tickRad) * (travel - 4)
          const x2 = radius + Math.sin(tickRad) * (travel + 4)
          const y2 = radius - Math.cos(tickRad) * (travel + 4)
          return (
            <line
              key={tick}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              className="stroke-neutral-400"
              strokeWidth={1}
            />
          )
        })}
        <line
          x1={radius}
          y1={radius}
          x2={dotX}
          y2={dotY}
          className="stroke-neutral-900"
          strokeWidth={2}
        />
        <circle cx={dotX} cy={dotY} r={6} className="fill-neutral-900" />
      </svg>
      <label className="flex w-full items-center gap-2 text-sm text-neutral-600">
        <span className="w-10 shrink-0">{Math.round(angleDeg)}°</span>
        <input
          type="range"
          min={0}
          max={359}
          value={Math.round(angleDeg)}
          onChange={(e) => onChange(Number(e.target.value))}
          className="flex-1"
          aria-label="Roll angle"
        />
      </label>
    </div>
  )
}
