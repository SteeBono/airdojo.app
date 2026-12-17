import { useId, useRef } from 'react'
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
  const control = useRef<HTMLDivElement>(null)
  const set = (next: number) =>
    onChange(
      wrap
        ? min + ((((next - min) % (max - min + 1)) + max - min + 1) % (max - min + 1))
        : Math.max(min, Math.min(max, next)),
    )
  const display = format(value)
  const adjust = (direction: -1 | 1) => {
    set(value + direction)
    control.current?.focus({ preventScroll: true })
  }
  return (
    <div className="game-setting-row game-stepper-row">
      <span id={id} className="game-stepper-label">
        {label}
      </span>
      <div className="game-stepper-controls">
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Decrease ${label}`}
          disabled={!wrap && value <= min}
          onClick={() => adjust(-1)}
          className="game-slider-step"
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <div
          ref={control}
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
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
            event.preventDefault()
            event.stopPropagation()
            if (event.key === 'Home') set(min)
            else if (event.key === 'End') set(max)
            else set(value + (event.key === 'ArrowLeft' ? -1 : 1))
          }}
          className="game-stepper-value"
        >
          {display}
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Increase ${label}`}
          disabled={!wrap && value >= max}
          onClick={() => adjust(1)}
          className="game-slider-step"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
