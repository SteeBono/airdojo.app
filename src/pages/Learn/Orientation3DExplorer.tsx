import { useEffect, useMemo, useState } from 'react'
import { Quaternion } from 'three'
import { PITCH_AXIS, YAW_AXIS, ROLL_AXIS } from '@/engine/conventions'
import { fromQuaternion, IDENTITY_ORIENTATION } from '@/engine/orientation'
import { computeRecommendedInput } from '@/engine/targeting'
import { useAmbientSceneStore } from '@/state/ambientSceneStore'
import type { CameraPreset } from '@/three/CameraRig'
import { StickVisualizer } from '@/svg/StickVisualizer'
import { TARGET_OPTIONS } from './targetOptions'

/**
 * Composes three independent sliders into one orientation: yaw ∘ pitch ∘
 * roll, about the fixed local axes from conventions.ts, a deterministic,
 * always-reproducible-from-the-three-values composition for exploring
 * orientations, not a model of continuous stick-driven rotation (that's
 * dynamic/continuous orientation training, not built yet).
 */
function composeOrientation(rollDeg: number, pitchDeg: number, yawDeg: number) {
  const qRoll = new Quaternion().setFromAxisAngle(ROLL_AXIS, (rollDeg * Math.PI) / 180)
  const qPitch = new Quaternion().setFromAxisAngle(PITCH_AXIS, (pitchDeg * Math.PI) / 180)
  const qYaw = new Quaternion().setFromAxisAngle(YAW_AXIS, (yawDeg * Math.PI) / 180)
  return fromQuaternion(qYaw.clone().multiply(qPitch).multiply(qRoll))
}

const CAMERA_PRESETS: { value: CameraPreset; label: string }[] = [
  { value: 'rear', label: 'Rear' },
  { value: 'front', label: 'Front' },
  { value: 'side', label: 'Side' },
  { value: 'top', label: 'Top' },
  { value: 'perspective', label: 'Perspective' },
  { value: 'free-orbit', label: 'Free orbit' },
]

/** Pure-roll presets, derived the same way exerciseGenerator.ts's difficulty tiers are. */
const ROLL_PRESETS: { label: string; roll: number }[] = [
  { label: 'Upright', roll: 0 },
  { label: 'Upside-down', roll: 180 },
  { label: 'Left-side', roll: 90 },
  { label: 'Right-side', roll: 270 },
  { label: '45°', roll: 45 },
]

type Axis = 'roll' | 'pitch' | 'yaw'

export function Orientation3DExplorer() {
  const [rollDeg, setRollDeg] = useState(0)
  const [pitchDeg, setPitchDeg] = useState(0)
  const [yawDeg, setYawDeg] = useState(0)
  const [frozen, setFrozen] = useState<Record<Axis, boolean>>({
    roll: false,
    pitch: false,
    yaw: false,
  })
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('free-orbit')
  const [showWorldAxes, setShowWorldAxes] = useState(true)
  const [showLocalAxes, setShowLocalAxes] = useState(true)
  const [showTarget, setShowTarget] = useState(true)
  const [targetIndex, setTargetIndex] = useState(0)

  const orientation = useMemo(
    () =>
      rollDeg === 0 && pitchDeg === 0 && yawDeg === 0
        ? IDENTITY_ORIENTATION
        : composeOrientation(rollDeg, pitchDeg, yawDeg),
    [rollDeg, pitchDeg, yawDeg],
  )

  const target = TARGET_OPTIONS[targetIndex]!.target
  const recommended = computeRecommendedInput(orientation, target)

  const setAmbientOrientation = useAmbientSceneStore((s) => s.setOrientation)
  const setAmbientCameraPreset = useAmbientSceneStore((s) => s.setCameraPreset)
  const setAmbientTarget = useAmbientSceneStore((s) => s.setTarget)
  const setAmbientShowWorldAxes = useAmbientSceneStore((s) => s.setShowWorldAxes)
  const setAmbientShowLocalAxes = useAmbientSceneStore((s) => s.setShowLocalAxes)
  const resetAmbientScene = useAmbientSceneStore((s) => s.reset)

  useEffect(() => {
    setAmbientOrientation(orientation)
  }, [orientation, setAmbientOrientation])

  useEffect(() => {
    setAmbientCameraPreset(cameraPreset)
  }, [cameraPreset, setAmbientCameraPreset])

  useEffect(() => {
    setAmbientTarget(showTarget ? target : null)
  }, [showTarget, target, setAmbientTarget])

  useEffect(() => {
    setAmbientShowWorldAxes(showWorldAxes)
  }, [showWorldAxes, setAmbientShowWorldAxes])

  useEffect(() => {
    setAmbientShowLocalAxes(showLocalAxes)
  }, [showLocalAxes, setAmbientShowLocalAxes])

  useEffect(() => {
    return () => {
      resetAmbientScene()
    }
  }, [resetAmbientScene])

  const handleReset = () => {
    if (!frozen.roll) setRollDeg(0)
    if (!frozen.pitch) setPitchDeg(0)
    if (!frozen.yaw) setYawDeg(0)
  }

  const applyRollPreset = (roll: number) => {
    if (!frozen.roll) setRollDeg(roll)
    if (!frozen.pitch) setPitchDeg(0)
    if (!frozen.yaw) setYawDeg(0)
  }

  const axisControls: {
    axis: Axis
    value: number
    setValue: (v: number) => void
  }[] = [
    {
      axis: 'roll',
      value: rollDeg,
      setValue: setRollDeg,
    },
    {
      axis: 'pitch',
      value: pitchDeg,
      setValue: setPitchDeg,
    },
    {
      axis: 'yaw',
      value: yawDeg,
      setValue: setYawDeg,
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="text-sm font-medium text-neutral-700">Camera</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {CAMERA_PRESETS.map((preset) => (
            <button
              key={preset.value}
              type="button"
              onClick={() => setCameraPreset(preset.value)}
              aria-pressed={cameraPreset === preset.value}
              className={`rounded-md border px-2.5 py-1 text-xs ${
                cameraPreset === preset.value
                  ? 'border-neutral-900 bg-neutral-900 text-white'
                  : 'border-neutral-300 text-neutral-700'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="space-y-3">
        {axisControls.map(({ axis, value, setValue }) => (
          <label key={axis} className="block text-sm text-neutral-700">
            <span className="flex items-center justify-between">
              <span className="capitalize">
                {axis}: {Math.round(value)}°
              </span>
              <span className="flex items-center gap-1 text-xs font-normal text-neutral-500">
                <input
                  type="checkbox"
                  checked={frozen[axis]}
                  onChange={(e) => setFrozen((f) => ({ ...f, [axis]: e.target.checked }))}
                />
                freeze
              </span>
            </span>
            <input
              type="range"
              min={-180}
              max={180}
              value={value}
              disabled={frozen[axis]}
              onChange={(e) => setValue(Number(e.target.value))}
              className="mt-1 w-full"
            />
          </label>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {ROLL_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => applyRollPreset(preset.roll)}
            className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs text-neutral-700"
          >
            {preset.label}
          </button>
        ))}
        <button
          type="button"
          onClick={handleReset}
          className="rounded-md border border-neutral-300 px-2.5 py-1 text-xs text-neutral-700"
        >
          Reset
        </button>
      </div>

      <div className="flex flex-wrap gap-4 text-sm text-neutral-700">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={showWorldAxes}
            onChange={(e) => setShowWorldAxes(e.target.checked)}
          />
          World axes
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={showLocalAxes}
            onChange={(e) => setShowLocalAxes(e.target.checked)}
          />
          Local axes
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={showTarget}
            onChange={(e) => setShowTarget(e.target.checked)}
          />
          Target
        </label>
      </div>

      <fieldset>
        <legend className="text-sm text-neutral-700">Target direction</legend>
        <div className="mt-2 flex gap-2">
          {TARGET_OPTIONS.map((option, i) => (
            <button
              key={option.label}
              type="button"
              onClick={() => setTargetIndex(i)}
              aria-pressed={targetIndex === i}
              className={`rounded-md border px-2.5 py-1 text-xs ${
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

      {showTarget && (
        <div className="flex items-center gap-3">
          <StickVisualizer
            x={0}
            y={0}
            ghost={recommended.degenerate ? null : recommended}
            size={80}
            label="Recommended stick input"
          />
          <span className="text-xs text-neutral-500">
            {recommended.degenerate ? 'Already aligned' : 'Recommended input'}
          </span>
        </div>
      )}
    </div>
  )
}
