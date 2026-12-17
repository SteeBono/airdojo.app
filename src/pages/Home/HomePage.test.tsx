import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { HomePage } from './HomePage'
import { RingsPage } from '@/pages/Play/RingsPage'
import { PlayPage } from '@/pages/Play/PlayPage'
import { MenuHeader } from '@/ui/shell/MenuHeader'

afterEach(cleanup)

function Location() {
  const location = useLocation()
  return (
    <output data-testid="location">
      {location.pathname}
      {location.search}
    </output>
  )
}

function renderMenu() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/play"
          element={
            <>
              <MenuHeader pathname="/play" gameplay={false} />
              <PlayPage />
            </>
          }
        />
        <Route
          path="/play/rings"
          element={
            <>
              <MenuHeader pathname="/play/rings" gameplay={false} />
              <RingsPage />
            </>
          }
        />
        <Route path="/practice" element={<Location />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('main menu', () => {
  it('shows the six intended destinations without a canvas or Dev link', () => {
    const { container } = renderMenu()
    for (const name of ['Play', 'Learn', 'Garage', 'Progress', 'Settings', 'Credits']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument()
    }
    expect(screen.queryByRole('link', { name: 'Dev' })).not.toBeInTheDocument()
    expect(container.querySelector('canvas')).toBeNull()
  })
  it('opens a 2D mode selector and preserves the Practice deep link', () => {
    const { container } = renderMenu()
    fireEvent.click(screen.getByRole('link', { name: 'Play' }))
    expect(screen.getByRole('heading', { name: 'Select training' })).toBeInTheDocument()
    expect(container.querySelector('canvas')).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'Speed Flip' }))
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/practice?mode=flip&exercise=speed-flip',
    )
  })
  it('browses rings without mounting a canvas, then starts the selected course', () => {
    const { container } = renderMenu()
    fireEvent.click(screen.getByRole('link', { name: 'Play' }))
    fireEvent.click(screen.getByRole('link', { name: 'Rings Maps' }))
    expect(screen.getByRole('heading', { name: 'Select course' })).toBeInTheDocument()
    expect(container.querySelector('canvas')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Slalom/ }))
    expect(screen.getByRole('button', { name: /Slalom/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('link', { name: /Start training/ }))
    expect(screen.getByTestId('location')).toHaveTextContent('/practice?mode=rings&course=slalom')
  })
  it('goes back to Play from the course browser', () => {
    renderMenu()
    fireEvent.click(screen.getByRole('link', { name: 'Play' }))
    fireEvent.click(screen.getByRole('link', { name: 'Rings Maps' }))
    fireEvent.click(screen.getByRole('link', { name: /Back to Play/ }))
    expect(screen.getByRole('heading', { name: 'Select training' })).toBeInTheDocument()
  })
  it('returns to the main menu from the mode selector', () => {
    renderMenu()
    fireEvent.click(screen.getByRole('link', { name: 'Play' }))
    fireEvent.click(screen.getByRole('link', { name: 'Main menu' }))
    expect(screen.getByRole('heading', { name: 'AirDojo' })).toBeInTheDocument()
  })
})
