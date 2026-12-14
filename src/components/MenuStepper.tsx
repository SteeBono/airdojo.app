import { useId } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

interface MenuStepperProps {
  label: string
  value: number
  min: number
  max: number
  /** Use integer positions; format maps them to a domain value. */
  format?: (value: number) => string
  onChange: (value: number) => void
  wrap?: boolean
  primary?: boolean
}

/** A single controller/keyboard focus target, with mouse-friendly arrow buttons. */
export function MenuStepper({
  label,
  value,
  min,
  max,
  format = String,
  onChange,
  wrap = false,
  primary = false,
}: MenuStepperProps) {
  const id = useId()
  const set = (next: number) =>
    onChange(
      wrap
        ? min + ((((next - min) % (max - min + 1)) + max - min + 1) % (max - min + 1))
        : Math.max(min, Math.min(max, next)),
    )
  const display = format(value)
  const buttonClass =
    'shrink-0 rounded-md p-2 text-neutral-700 hover:bg-neutral-200 disabled:opacity-30'
  return (
    <div className="space-y-1">
      <span id={id} className="block text-sm font-medium text-neutral-700">
        {label}
      </span>
      <div className="flex items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-50 p-1 focus-within:border-blue-500">
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Decrease ${label}`}
          disabled={!wrap && value <= min}
          onClick={() => set(value - 1)}
          className={buttonClass}
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <div
          tabIndex={0}
          role="spinbutton"
          aria-labelledby={id}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={display}
          data-pad-focus
          data-pad-adjust
          data-pad-primary={primary ? '' : undefined}
          onKeyDown={(event) => {
            if (
              !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(
                event.key,
              )
            )
              return
            event.preventDefault()
            event.stopPropagation()
            if (event.key === 'Home') set(min)
            else if (event.key === 'End') set(max)
            else set(value + (event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 1))
          }}
          className="min-w-0 flex-1 rounded-md py-2 text-center text-sm font-semibold tabular-nums text-neutral-900 focus-visible:outline-blue-500"
        >
          {display}
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Increase ${label}`}
          disabled={!wrap && value >= max}
          onClick={() => set(value + 1)}
          className={buttonClass}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
