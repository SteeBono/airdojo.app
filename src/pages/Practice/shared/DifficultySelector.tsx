import { GameButton } from '@/ui/components/GameButton'
import type { DifficultyLevel } from '@/engine/types'

interface DifficultySelectorProps {
  value: DifficultyLevel
  onChange: (value: DifficultyLevel) => void
}

const OPTIONS: {
  value: DifficultyLevel
  label: string
}[] = [
  { value: 'cardinal', label: 'Cardinal' },
  { value: 'diagonal', label: 'Diagonal' },
  { value: 'arbitrary', label: 'Arbitrary' },
]

export function DifficultySelector({ value, onChange }: DifficultySelectorProps) {
  return (
    <fieldset className="game-option-row">
      <legend className="text-sm font-medium text-neutral-700">Difficulty</legend>
      <div className="game-option-group">
        {OPTIONS.map((option) => (
          <GameButton
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={value === option.value}
          >
            {option.label}
          </GameButton>
        ))}
      </div>
    </fieldset>
  )
}
