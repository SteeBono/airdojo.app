import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SliderRow, ToggleRow } from './SettingRows'
import { SettingInfoContext } from './settingInfo'

describe('game settings controls', () => {
  it('uses the existing range semantics and exposes precise step controls', () => {
    const onChange = vi.fn()
    const select = vi.fn()
    render(
      <SettingInfoContext.Provider value={select}>
        <SliderRow
          label="Sensitivity"
          value={1}
          min={0.5}
          max={2}
          step={0.05}
          defaultValue={1}
          onChange={onChange}
        />
      </SettingInfoContext.Provider>,
    )
    const slider = screen.getByRole('slider', { name: 'Sensitivity' })
    fireEvent.focus(slider)
    expect(select).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Sensitivity', defaultValue: '1.00' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Increase Sensitivity' }))
    expect(onChange).toHaveBeenLastCalledWith(1.05)
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Sensitivity' }))
    expect(onChange).toHaveBeenLastCalledWith(0.95)
    fireEvent.change(slider, { target: { value: '1.5' } })
    expect(onChange).toHaveBeenLastCalledWith(1.5)
  })
  it('keeps toggle semantics and delegates changes to the store callback', () => {
    const onChange = vi.fn()
    render(<ToggleRow label="Analog throttle" checked={true} onChange={onChange} />)
    const toggle = screen.getByRole('switch', { name: 'Analog throttle' })
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(toggle)
    expect(onChange).toHaveBeenCalledWith(false)
  })
})
