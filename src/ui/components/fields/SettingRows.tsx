import { useId, useRef, type CSSProperties } from 'react'
import { useSettingInfo } from './settingInfo'
import { stepSliderValue } from './sliderValue'

interface SliderRowProps {
  label: string
  description?: string
  defaultValue?: number
  value: number
  min: number
  max: number
  step: number
  format?: (value: number) => string
  onChange: (value: number) => void
}

export function SliderRow({
  label,
  description,
  defaultValue,
  value,
  min,
  max,
  step,
  format = (v) => v.toFixed(2),
  onChange,
}: SliderRowProps) {
  const id = useId()
  const slider = useRef<HTMLInputElement>(null)
  const info = useSettingInfo({
    title: label,
    description:
      description ??
      `Adjust ${label.toLowerCase()} using the slider or the left and right controls.`,
    defaultValue: defaultValue === undefined ? undefined : format(defaultValue),
    detail: `Range: ${format(min)} to ${format(max)}`,
  })
  const adjust = (direction: -1 | 1) => {
    onChange(stepSliderValue(value, min, max, step, direction))
    slider.current?.focus({ preventScroll: true })
  }
  const progress = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0
  return (
    <div className="game-setting-row" {...info}>
      <label htmlFor={id}>{label}</label>
      <div className="game-slider-controls">
        <button
          type="button"
          className="game-slider-step"
          tabIndex={-1}
          aria-label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => adjust(-1)}
        >
          −
        </button>
        <input
          ref={slider}
          id={id}
          type="range"
          className="game-slider"
          min={min}
          max={max}
          step={step}
          value={value}
          style={{ '--slider-fill': `${progress}%` } as CSSProperties}
          aria-valuetext={format(value)}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <button
          type="button"
          className="game-slider-step"
          tabIndex={-1}
          aria-label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => adjust(1)}
        >
          +
        </button>
        <output htmlFor={id} className="game-slider-value">
          {format(value)}
        </output>
      </div>
    </div>
  )
}

interface ToggleRowProps {
  label: string
  description?: string
  defaultValue?: boolean
  checked: boolean
  onChange: (checked: boolean) => void
}

export function ToggleRow({ label, description, defaultValue, checked, onChange }: ToggleRowProps) {
  const info = useSettingInfo({
    title: label,
    description: description ?? `Enable or disable ${label.toLowerCase()}.`,
    defaultValue: defaultValue === undefined ? undefined : defaultValue ? 'On' : 'Off',
  })
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      className="game-setting-row game-setting-toggle"
      onClick={() => onChange(!checked)}
      {...info}
    >
      <span>
        {label}
        {description && <small>{description}</small>}
      </span>
      <span className="game-toggle-state">
        <span>{checked ? 'ON' : 'OFF'}</span>
        <span className="game-toggle-track" aria-hidden="true">
          <i />
        </span>
      </span>
    </button>
  )
}
