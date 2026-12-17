import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { RecoveryScreen } from './RecoveryScreen'
import { GraphicsInitializationError } from './graphicsRecovery'
import { resetLocalData } from './resetLocalData'

vi.mock('./resetLocalData', () => ({
  resetLocalData: vi.fn(),
  resetSettingsOnly: vi.fn(),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('recovery screen', () => {
  it('offers recovery without requiring a WebGL canvas', () => {
    const { container } = render(
      <RecoveryScreen
        failed
        error={new GraphicsInitializationError('GL_RENDERER = Disabled', null)}
      />,
    )
    expect(
      screen.getByRole('heading', { name: 'Graphics initialization failed' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry initialization' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset settings only' })).toBeInTheDocument()
    expect(screen.getByText('GL_RENDERER = Disabled', { exact: false })).toBeInTheDocument()
    expect(container.querySelector('canvas')).toBeNull()
  })

  it('requires confirmation and reports partial resets', async () => {
    vi.mocked(resetLocalData).mockResolvedValue([
      { area: 'Training progress', message: 'Close other AirDojo tabs.' },
    ])
    render(<RecoveryScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Reset all local data' }))
    expect(resetLocalData).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(resetLocalData).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reset all local data' }))
    fireEvent.click(screen.getByRole('button', { name: 'Erase & restart' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Reset incomplete'))
    expect(resetLocalData).toHaveBeenCalledTimes(1)
  })
})
