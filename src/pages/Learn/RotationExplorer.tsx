import { useState } from 'react'
import { Quaternion } from 'three'
import { ROLL_AXIS } from '@/engine/conventions'
import { fromQuaternion, IDENTITY_ORIENTATION } from '@/engine/orientation'
import { computeRecommendedInput } from '@/engine/targeting'
import { VehicleSilhouette2D } from '@/svg/VehicleSilhouette2D'
import { AxisDiagram2D } from '@/svg/AxisDiagram2D'
import { RotationDial } from '@/svg/RotationDial'
import { StickVisualizer } from '@/svg/StickVisualizer'
import { TARGET_OPTIONS } from './targetOptions'

export function RotationExplorer() {
  const [rollDeg, setRollDeg] = useState(0)
  const [targetIndex, setTargetIndex] = useState(0)

  const orientation =
    rollDeg === 0
      ? IDENTITY_ORIENTATION
      : fromQuaternion(new Quaternion().setFromAxisAngle(ROLL_AXIS, (rollDeg * Math.PI) / 180))

  const target = TARGET_OPTIONS[targetIndex]!.target
  const recommended = computeRecommendedInput(orientation, target)

  return (
    <div className="rounded-lg border border-neutral-200 p-6">
      <div className="grid grid-cols-1 gap-8 sm:grid-cols-3">
        <div className="flex flex-col items-center gap-3">
          <VehicleSilhouette2D orientation={orientation} />
          <span className="text-xs text-neutral-500">Vehicle, viewed from behind</span>
        </div>

        <div className="flex flex-col items-center gap-3">
          <RotationDial angleDeg={rollDeg} onChange={setRollDeg} />
          <span className="text-xs text-neutral-500">Roll angle</span>
        </div>

        <div className="flex flex-col items-center gap-3">
          <AxisDiagram2D orientation={orientation} />
          <span className="text-xs text-neutral-500">
            Dashed = world axes (fixed). Solid = local axes (rotate with the vehicle).
          </span>
        </div>
      </div>

      <div className="mt-8 flex flex-col items-center gap-4 border-t border-neutral-200 pt-6 sm:flex-row sm:justify-center sm:gap-10">
        <fieldset>
          <legend className="text-sm text-neutral-700">Nose should point toward...</legend>
          <div className="mt-2 flex gap-2">
            {TARGET_OPTIONS.map((option, i) => (
              <button
                key={option.label}
                type="button"
                onClick={() => setTargetIndex(i)}
                aria-pressed={targetIndex === i}
                className={`rounded-md border px-3 py-1.5 text-sm ${
                  targetIndex === i
                    ? 'border-neutral-900 bg-neutral-900 text-white'
                    : 'border-neutral-300 text-neutral-700'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col items-center gap-2">
          <StickVisualizer
            x={0}
            y={0}
            ghost={recommended.degenerate ? null : recommended}
            label="Recommended stick input"
          />
          <span className="text-xs text-neutral-500">
            {recommended.degenerate
              ? 'Target already aligned, no input needed'
              : 'Recommended stick input'}
          </span>
        </div>
      </div>
    </div>
  )
}
