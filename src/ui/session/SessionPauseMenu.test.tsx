import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionPauseMenu } from './SessionPauseMenu'

afterEach(cleanup)

function renderPauseMenu(resumeBlocked = false) {
  const onResume = vi.fn()
  const onRestart = vi.fn()
  const onSettings = vi.fn()
  const view = render(
    <MemoryRouter>
      <SessionPauseMenu
        modeLabel="Free Play"
        restartLabel="Restart training"
        resumeBlocked={resumeBlocked}
        onResume={onResume}
        onRestart={onRestart}
        onSettings={onSettings}
      >
        <button type="button">Mode-specific control</button>
      </SessionPauseMenu>
    </MemoryRouter>,
  )
  return { ...view, onResume, onRestart, onSettings }
}

describe('session pause menu', () => {
  it('renders only DOM controls and delegates the session actions', () => {
    const { container, onResume, onRestart, onSettings } = renderPauseMenu()
    expect(container.querySelector('canvas')).toBeNull()
    expect(container.querySelector('[data-pause-root][data-menu-spatial]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Mode-specific control' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Change mode' })).toHaveAttribute('href', '/play')
    expect(screen.getByRole('link', { name: 'Exit to main menu' })).toHaveAttribute('href', '/')
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }))
    fireEvent.click(screen.getByRole('button', { name: 'Restart training' }))
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    expect(onResume).toHaveBeenCalledOnce()
    expect(onRestart).toHaveBeenCalledOnce()
    expect(onSettings).toHaveBeenCalledOnce()
  })

  it('blocks resume and restart until scene preparation completes', () => {
    const { onResume, onRestart } = renderPauseMenu(true)
    const resume = screen.getByRole('button', { name: 'Preparing training…' })
    const restart = screen.getByRole('button', { name: 'Restart training' })
    expect(resume).toBeDisabled()
    expect(restart).toBeDisabled()
    fireEvent.click(resume)
    fireEvent.click(restart)
    expect(onResume).not.toHaveBeenCalled()
    expect(onRestart).not.toHaveBeenCalled()
  })
})
