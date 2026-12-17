import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PracticePage } from './PracticePage'

const lifecycle = vi.hoisted(() => ({ mount: vi.fn(), unmount: vi.fn(), release: vi.fn() }))
vi.mock('@/input/gameplayInput', () => ({ requestGameplayRelease: lifecycle.release }))
vi.mock('./session/sessionRegistry', () => {
  const entry = (mode: string) =>
    function Entry() {
      useEffect(() => {
        lifecycle.mount(mode)
        return () => {
          lifecycle.unmount(mode)
        }
      }, [])
      return <span>{mode}</span>
    }
  return {
    PRACTICE_SESSIONS: {
      arena: entry('arena'),
      'native-course': entry('rings'),
      spatial: entry('spatial'),
    },
  }
})

function NavigationHarness() {
  const navigate = useNavigate()
  return (
    <>
      <button onClick={() => navigate('/practice?mode=rings&course=one')}>Rings</button>
      <button onClick={() => navigate('/practice?mode=rings&course=two')}>Next map</button>
      <button onClick={() => navigate('/practice?mode=arena')}>Arena</button>
      <PracticePage />
    </>
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('practice session lifecycle', () => {
  it('mounts only the active entry, releases input on mode changes and retains Rings on map changes', () => {
    render(
      <MemoryRouter initialEntries={['/practice?mode=arena']}>
        <NavigationHarness />
      </MemoryRouter>,
    )
    expect(lifecycle.mount.mock.calls).toEqual([['arena']])
    fireEvent.click(screen.getByRole('button', { name: 'Rings' }))
    expect(lifecycle.unmount.mock.calls).toEqual([['arena']])
    expect(lifecycle.mount.mock.calls).toEqual([['arena'], ['rings']])
    fireEvent.click(screen.getByRole('button', { name: 'Next map' }))
    expect(lifecycle.mount).toHaveBeenCalledTimes(2)
    expect(lifecycle.unmount).toHaveBeenCalledTimes(1)
    expect(lifecycle.release).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole('button', { name: 'Arena' }))
    expect(lifecycle.unmount.mock.calls).toEqual([['arena'], ['rings']])
    expect(lifecycle.mount.mock.calls).toEqual([['arena'], ['rings'], ['arena']])
  })
})
