import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSettingsStore } from '@/state/settingsStore'
import { GaragePage } from './GaragePage'

vi.mock('./GarageScene', () => ({
  GarageScene: ({ model, skin }: { model: string; skin: string }) => (
    <canvas data-testid="garage-scene" data-model={model} data-skin={skin} />
  ),
}))

beforeEach(() => useSettingsStore.getState().resetToDefaults())
afterEach(() => {
  cleanup()
  useSettingsStore.getState().resetToDefaults()
})

describe('garage', () => {
  it(
    'uses the shared model and skin settings and updates the showroom preview',
    { timeout: 20_000 },
    () => {
      render(
        <MemoryRouter>
          <GaragePage />
        </MemoryRouter>,
      )
      fireEvent.click(screen.getByRole('button', { name: /Ryvex/ }))
      fireEvent.click(screen.getByRole('button', { name: 'Select Blue' }))
      expect(useSettingsStore.getState().vehicleModel).toBe('ryvex')
      expect(useSettingsStore.getState().vehicleSkin).toBe('blue')
      expect(screen.getByRole('button', { name: 'Select Blue' })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      expect(screen.getByRole('link', { name: /Test drive/ })).toHaveAttribute(
        'href',
        '/practice?mode=arena',
      )
      expect(screen.getByTestId('garage-scene')).toHaveAttribute('data-model', 'ryvex')
      expect(screen.getByTestId('garage-scene')).toHaveAttribute('data-skin', 'blue')
    },
  )
  it('hides unsupported skin options for the procedural model', () => {
    render(
      <MemoryRouter>
        <GaragePage />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Procedural/ }))
    expect(screen.queryByRole('button', { name: 'Select Blue' })).not.toBeInTheDocument()
    expect(screen.getByText(/no customizable skins/)).toBeInTheDocument()
  })
})
