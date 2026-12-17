import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PracticePage } from './PracticePage'

const modules = vi.hoisted(() => ({
  loaded: [] as string[],
  resolveRings: undefined as (() => void) | undefined,
}))
vi.mock('@/input/gameplayInput', () => ({ requestGameplayRelease: vi.fn() }))
vi.mock('./modes/arena/ArenaSession', () => {
  modules.loaded.push('arena')
  return { ArenaSession: () => <p>Arena session</p> }
})
vi.mock('./modes/rings/RingsSession', async () => {
  modules.loaded.push('rings')
  await new Promise<void>((resolve) => {
    modules.resolveRings = resolve
  })
  return { RingsSession: () => <p>Rings session</p> }
})
vi.mock('./modes/spatial/SpatialSession', () => {
  modules.loaded.push('spatial')
  return { SpatialSession: () => null }
})
vi.mock('./modes/dodge/DodgeSession', () => {
  modules.loaded.push('dodge')
  return { DodgeSession: () => null }
})
vi.mock('./modes/air-roll/AirRollSession', () => {
  modules.loaded.push('air-roll')
  return { AirRollSession: () => null }
})
vi.mock('./modes/kickoff/KickoffSession', () => {
  modules.loaded.push('kickoff')
  return { KickoffSession: () => null }
})
vi.mock('./modes/flips/FlipSessions', () => {
  modules.loaded.push('flips')
  return {
    HalfFlipSession: () => null,
    SpeedFlipSession: () => null,
    DiagonalFlipSession: () => null,
  }
})

function Harness() {
  const navigate = useNavigate()
  return (
    <>
      <button onClick={() => navigate('/practice?mode=rings')}>Open Rings</button>
      <PracticePage />
    </>
  )
}

afterEach(cleanup)

describe('lazy Practice entries', () => {
  it('loads the selected module only and blocks gameplay while the next module loads', async () => {
    render(
      <MemoryRouter initialEntries={['/practice?mode=arena']}>
        <Harness />
      </MemoryRouter>,
    )
    expect(await screen.findByText('Arena session')).toBeInTheDocument()
    expect(modules.loaded).toEqual(['arena'])
    fireEvent.click(screen.getByRole('button', { name: 'Open Rings' }))
    const loading = await screen.findByRole('heading', { name: 'Loading training' })
    expect(loading.closest('[data-gameplay-blocked]')).not.toBeNull()
    expect(screen.queryByText('Rings session')).not.toBeInTheDocument()
    await vi.waitFor(() => expect(modules.resolveRings).toBeDefined())
    await act(async () => {
      modules.resolveRings?.()
    })
    expect(await screen.findByText('Rings session')).toBeInTheDocument()
    expect(modules.loaded).toEqual(['arena', 'rings'])
    expect(document.querySelector('[data-gameplay-blocked]')).toBeNull()
  })
})
