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
    <fieldset>
      <legend className="text-sm font-medium text-neutral-700">Difficulty</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={value === option.value}
            className={`rounded-md border px-3 py-1.5 text-sm ${
              value === option.value
                ? 'border-neutral-900 bg-neutral-900 text-white'
                : 'border-neutral-300 text-neutral-700'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
