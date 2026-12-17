import { SliderRow, ToggleRow } from '@/ui/components/fields/SettingRows'
import { GameButton } from '@/ui/components/GameButton'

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
      <SliderRow
        label="Ring count"
        min={2}
        max={50}
        step={1}
        value={ringCount}
        format={String}
        onChange={onRingCountChange}
      />
      <SliderRow
        label="Difficulty"
        min={0}
        max={20}
        step={1}
        value={Math.round(difficulty * 20)}
        format={(v) => `${v < 7 ? 'Easy' : v < 14 ? 'Medium' : 'Hard'} · ${v * 5}%`}
        onChange={(v) => onDifficultyChange(v / 20)}
      />
      <ToggleRow
        label="Banked rings"
        checked={requireOrientation}
        onChange={onRequireOrientationChange}
      />
      <label className="flex flex-col gap-1 text-sm font-medium text-neutral-700">
        Seed
        <input
          type="number"
          step={1}
          value={seed}
          onChange={(e) => onSeedChange(Math.round(Number(e.target.value)))}
          className="game-select w-full tabular-nums"
        />
      </label>
      <GameButton
        type="button"
        onClick={() => onSeedChange(Math.floor(Math.random() * 2147483647))}
      >
        Random seed
      </GameButton>
      <GameButton variant="primary" type="button" onClick={onGenerate}>
        Generate course
      </GameButton>
      {isProcedural && (
        <GameButton type="button" onClick={onUseHandAuthored}>
          Load default curated course
        </GameButton>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
