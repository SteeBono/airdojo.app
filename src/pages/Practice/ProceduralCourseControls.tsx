import { MenuStepper } from '@/components/MenuStepper'

interface ProceduralCourseControlsProps {
  seed: number
  onSeedChange: (seed: number) => void
  onGenerate: () => void
  onUseHandAuthored: () => void
  isProcedural: boolean
  error: string | null
  requireOrientation: boolean
  onRequireOrientationChange: (enabled: boolean) => void
  ringCount: number
  onRingCountChange: (ringCount: number) => void
  difficulty: number
  onDifficultyChange: (difficulty: number) => void
}

export function ProceduralCourseControls({
  seed,
  onSeedChange,
  onGenerate,
  onUseHandAuthored,
  isProcedural,
  error,
  requireOrientation,
  onRequireOrientationChange,
  ringCount,
  onRingCountChange,
  difficulty,
  onDifficultyChange,
}: ProceduralCourseControlsProps) {
  return (
    <div className="flex flex-col gap-3">
      <MenuStepper
        label="Ring count"
        min={2}
        max={50}
        value={ringCount}
        onChange={onRingCountChange}
      />
      <MenuStepper
        label="Difficulty"
        min={0}
        max={20}
        value={Math.round(difficulty * 20)}
        format={(v) => `${v < 7 ? 'Easy' : v < 14 ? 'Medium' : 'Hard'} · ${v * 5}%`}
        onChange={(v) => onDifficultyChange(v / 20)}
      />
      <button
        type="button"
        role="switch"
        aria-checked={requireOrientation}
        onClick={() => onRequireOrientationChange(!requireOrientation)}
        className="flex items-center justify-between rounded-lg border border-neutral-200 px-3 py-2 text-sm"
      >
        <span>Banked rings</span>
        <span
          className={`rounded-full px-2 py-1 text-xs font-semibold ${requireOrientation ? 'bg-blue-600 text-white' : 'bg-neutral-100 text-neutral-600'}`}
        >
          {requireOrientation ? 'ON' : 'OFF'}
        </span>
      </button>
      <label className="flex flex-col gap-1 text-sm font-medium text-neutral-700">
        Seed
        <input
          type="number"
          step={1}
          value={seed}
          onChange={(e) => onSeedChange(Math.round(Number(e.target.value)))}
          className="w-full rounded-lg border border-neutral-300 px-3 py-2 tabular-nums"
        />
      </label>
      <button
        type="button"
        onClick={() => onSeedChange(Math.floor(Math.random() * 2147483647))}
        className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
      >
        Random seed
      </button>
      <button
        type="button"
        onClick={onGenerate}
        className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white"
      >
        Generate course
      </button>
      {isProcedural && (
        <button
          type="button"
          onClick={onUseHandAuthored}
          className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
        >
          Load default curated course
        </button>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
