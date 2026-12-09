import { useState } from 'react'
import { Quaternion } from 'three'
import { ROLL_AXIS } from '@/engine/conventions'
import { fromQuaternion, IDENTITY_ORIENTATION } from '@/engine/orientation'
import { computeRecommendedInput } from '@/engine/targeting'
import type { TargetDirection } from '@/engine/types'
import { VehicleSilhouette2D } from '@/svg/VehicleSilhouette2D'
import { StickVisualizer } from '@/svg/StickVisualizer'

type RollDirection = 'left' | 'right'
type TargetSide = 'left' | 'right'

export function SimpleAirRollSimulator() {
  const [rollDirection, setRollDirection] = useState<RollDirection>('left')
  const [angle, setAngle] = useState(90)
  const [target, setTarget] = useState<TargetSide>('left')

  const rollDeg = rollDirection === 'left' ? -angle : angle
  const orientation =
    rollDeg === 0
      ? IDENTITY_ORIENTATION
      : fromQuaternion(new Quaternion().setFromAxisAngle(ROLL_AXIS, (rollDeg * Math.PI) / 180))
  const targetDirection: TargetDirection = {
    kind: 'world-space',
    vector: target === 'left' ? [-1, 0, 0] : [1, 0, 0],
  }
  const recommended = computeRecommendedInput(orientation, targetDirection)

  return (
    <div className="rounded-lg border border-neutral-200 p-6">
      <div className="flex flex-wrap gap-6">
        <fieldset>
          <legend className="text-sm text-neutral-700">Roll direction</legend>
          <div className="mt-2 flex gap-2">
            {(['left', 'right'] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={rollDirection === d}
                onClick={() => setRollDirection(d)}
                className={`rounded-md border px-3 py-1.5 text-sm ${
                  rollDirection === d
                    ? 'border-neutral-900 bg-neutral-900 text-white'
                    : 'border-neutral-300 text-neutral-700'
                }`}
              >
                Air Roll {d === 'left' ? 'Left' : 'Right'}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm text-neutral-700">Desired direction</legend>
          <div className="mt-2 flex gap-2">
            {(['left', 'right'] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={target === t}
                onClick={() => setTarget(t)}
                className={`rounded-md border px-3 py-1.5 text-sm ${
                  target === t
                    ? 'border-neutral-900 bg-neutral-900 text-white'
                    : 'border-neutral-300 text-neutral-700'
                }`}
              >
                {t === 'left' ? '← Left' : 'Right →'}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="mt-6 flex items-center justify-center gap-10">
        <div className="flex flex-col items-center gap-2">
          <VehicleSilhouette2D orientation={orientation} size={140} />
          <span className="text-xs text-neutral-500">{angle}°</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          <StickVisualizer x={0} y={0} ghost={recommended} size={120} label="Recommended input" />
          <span className="text-xs text-neutral-500">Input to perform</span>
        </div>
      </div>

      <label className="mt-6 block text-sm text-neutral-700">
        <span className="flex items-center justify-between">
          <span>Car rotation</span>
          <strong>{angle}°</strong>
        </span>
        <input
          type="range"
          min={0}
          max={360}
          step={15}
          value={angle}
          onChange={(e) => setAngle(Number(e.target.value))}
          className="mt-1 w-full"
        />
      </label>
      <div className="mt-1 flex justify-between text-xs text-neutral-400">
        {[0, 90, 180, 270, 360].map((t) => (
          <span key={t}>{t}°</span>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setAngle((a) => (a + 45) % 360)}
        className="mt-3 w-full rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700"
      >
        Advance by 45°
      </button>
    </div>
  )
}
