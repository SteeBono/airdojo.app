import { Move3D, Rotate3D, Orbit, CircleDot, RotateCcw, Timer, Box } from 'lucide-react'
import { controllerShoulders, useControllerId } from '@/input/gamepadIdentity'
import { isFlipMode, type PracticeMode } from './practiceModes'

const MODES = [
  {
    id: 'spatial',
    label: 'Spatial',
    icon: Move3D,
  },
  { id: 'dodge', label: 'Dodge', icon: Rotate3D },
  {
    id: 'half-flip',
    label: 'Flip',
    icon: RotateCcw,
  },
  { id: 'kickoff', label: 'Kickoff', icon: Timer },
  { id: 'arena', label: 'Arena', icon: Box },
  {
    id: 'air-roll',
    label: 'Air Roll',
    icon: Orbit,
  },
  {
    id: 'native-course',
    label: 'Rings',
    icon: CircleDot,
  },
] as const

interface PracticeModeSelectorProps {
  mode: PracticeMode
  onChange: (mode: PracticeMode) => void
}

export function PracticeModeSelector({ mode, onChange }: PracticeModeSelectorProps) {
  const id = useControllerId()
  const [left, right] = controllerShoulders(id)
  const selectedMode = isFlipMode(mode) ? 'half-flip' : mode
  const select = (next: PracticeMode) =>
    onChange(next === 'half-flip' && isFlipMode(mode) ? mode : next)
  const cycle = (delta: number) =>
    select(
      MODES[
        (MODES.findIndex((item) => item.id === selectedMode) + delta + MODES.length) % MODES.length
      ]!.id,
    )
  return (
    <div className="pointer-events-auto flex max-w-full items-center justify-center gap-2">
      {id && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Previous practice mode"
          onClick={() => cycle(-1)}
          className="rounded-md border border-white/30 bg-black/50 px-2 py-1 text-xs font-semibold text-white"
        >
          {left}
        </button>
      )}
      <div
        data-pad-tabs
        className="flex min-w-0 flex-wrap items-center justify-center gap-1 rounded-xl border border-white/10 bg-black/60 p-1.5-md"
      >
        {MODES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={selectedMode === id}
            onClick={() => select(id)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium sm:px-5 sm:py-2.5 ${selectedMode === id ? 'bg-blue-600 text-white shadow-lg' : 'text-white/70 hover:bg-white/10 hover:text-white'}`}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      {id && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Next practice mode"
          onClick={() => cycle(1)}
          className="rounded-md border border-white/30 bg-black/50 px-2 py-1 text-xs font-semibold text-white"
        >
          {right}
        </button>
      )}
    </div>
  )
}
