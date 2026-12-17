import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSettingsStore } from '@/state/settingsStore'
import { MenuStepper } from '@/ui/components/MenuStepper'
import { SimulationSpeedControl } from './SimulationSpeedControl'

describe('shared session controls', () => {
  beforeEach(() => useSettingsStore.getState().setPracticeSetting('simulationSpeed', 1))
  afterEach(() => {
    cleanup()
    useSettingsStore.getState().setPracticeSetting('simulationSpeed', 1)
  })

  it('updates the shared simulation speed using presets and five-percent steps', () => {
    render(<SimulationSpeedControl />)
    const slider = screen.getByRole('slider', { name: 'Simulation speed' })
    expect(slider.getAttribute('aria-valuetext')).toBe('100%')
    fireEvent.click(screen.getByRole('button', { name: '150%' }))
    expect(useSettingsStore.getState().practiceSettings.simulationSpeed).toBe(1.5)
    expect(slider.getAttribute('aria-valuetext')).toBe('150%')
    fireEvent.click(screen.getByRole('button', { name: 'Decrease Simulation speed' }))
    expect(useSettingsStore.getState().practiceSettings.simulationSpeed).toBe(1.45)
    fireEvent.change(slider, { target: { value: '0.75' } })
    expect(useSettingsStore.getState().practiceSettings.simulationSpeed).toBe(0.75)
  })

  it('preserves speed limits and disabled step buttons', () => {
    render(<SimulationSpeedControl />)
    fireEvent.click(screen.getByRole('button', { name: '25%' }))
    expect(
      (screen.getByRole('button', { name: 'Decrease Simulation speed' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: '200%' }))
    expect(
      (screen.getByRole('button', { name: 'Increase Simulation speed' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
  })

  it('keeps categorical steppers navigable and wraps at the boundaries', () => {
    const onChange = vi.fn()
    render(
      <MenuStepper
        label="Course type"
        min={0}
        max={1}
        value={0}
        format={(v) => (v === 0 ? 'Curated' : 'Procedural')}
        onChange={onChange}
        wrap
      />,
    )
    const control = screen.getByRole('spinbutton', { name: 'Course type' })
    fireEvent.keyDown(control, { key: 'ArrowLeft' })
    expect(onChange).toHaveBeenLastCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: 'Increase Course type' }))
    expect(onChange).toHaveBeenLastCalledWith(1)
    expect(document.activeElement).toBe(control)
  })

  it('leaves vertical keys to menu navigation rather than changing the selected value', () => {
    const onChange = vi.fn()
    const onNavigate = vi.fn()
    render(
      <div onKeyDown={onNavigate}>
        <MenuStepper label="Fall Recovery" min={0} max={2} value={1} onChange={onChange} />
      </div>,
    )
    const control = screen.getByRole('spinbutton', { name: 'Fall Recovery' })
    fireEvent.keyDown(control, { key: 'ArrowDown' })
    fireEvent.keyDown(control, { key: 'ArrowUp' })
    expect(onNavigate).toHaveBeenCalledTimes(2)
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.keyDown(control, { key: 'ArrowLeft' })
    expect(onChange).toHaveBeenLastCalledWith(0)
    fireEvent.keyDown(control, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith(2)
    expect(onNavigate).toHaveBeenCalledTimes(2)
  })
})
