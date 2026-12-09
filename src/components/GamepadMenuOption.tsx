import { ChevronLeft, ChevronRight } from 'lucide-react'

interface GamepadMenuOptionProps {
  label: string
  value: string | number
  selected: boolean
  onPrevious: () => void
  onNext: () => void
  onSelect: () => void
}

export function GamepadMenuOption({
  label,
  value,
  selected,
  onPrevious,
  onNext,
  onSelect,
}: GamepadMenuOptionProps) {
  return (
    <div
      onMouseEnter={onSelect}
      onFocus={onSelect}
      className={`rounded-xl border p-3 transition-colors ${
        selected
          ? 'border-blue-400 bg-blue-600/20 ring-1 ring-blue-400'
          : 'border-white/10 bg-white/5'
      }`}
    >
      <div className="text-xs font-medium text-white/50">
        {label}
      </div>

      <div className="mt-1 flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label={`Previous ${label}`}
          onClick={onPrevious}
          className="rounded-md p-1.5 text-white hover:bg-white/10"
        >
          <ChevronLeft size={18} />
        </button>

        <span className="text-center text-sm font-semibold text-white">
          {value}
        </span>

        <button
          type="button"
          aria-label={`Next ${label}`}
          onClick={onNext}
          className="rounded-md p-1.5 text-white hover:bg-white/10"
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  )
}