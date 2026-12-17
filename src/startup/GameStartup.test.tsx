import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GameStartup } from './GameStartup'

const offline = vi.hoisted(() => ({ prepare: vi.fn(), protect: vi.fn(), pack: vi.fn() }))
vi.mock('@/assets/assetResolver', () => ({ prepareRuntimeAssets: offline.pack }))
vi.mock('./offlineAssets', () => ({ prepareOfflineAssets: offline.prepare }))
vi.mock('./persistentStorage', () => ({ protectOfflineStorage: offline.protect }))

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

describe('offline startup gate', () => {
  it('does not prepare offline assets in development', () => {
    vi.stubEnv('PROD', false)
    render(
      <GameStartup>
        <p>Menu ready</p>
      </GameStartup>,
    )
    expect(screen.getByText('Menu ready')).toBeInTheDocument()
    expect(offline.prepare).not.toHaveBeenCalled()
    expect(offline.pack).not.toHaveBeenCalled()
  })

  it('mounts the menu when the full offline package is ready', async () => {
    vi.stubEnv('PROD', true)
    offline.prepare.mockResolvedValue(undefined)
    offline.protect.mockResolvedValue('granted')
    offline.pack.mockResolvedValue(undefined)
    render(
      <GameStartup>
        <p>Menu ready</p>
      </GameStartup>,
    )
    expect(screen.getByRole('heading', { name: 'Preparing AirDojo' })).toBeInTheDocument()
    expect(await screen.findByText('Menu ready')).toBeInTheDocument()
    expect(offline.prepare).toHaveBeenCalledOnce()
    expect(offline.pack).toHaveBeenCalledWith()
    expect(offline.protect).toHaveBeenCalledOnce()
  })

  it('allows the existing online fallback if offline preparation fails', async () => {
    vi.stubEnv('PROD', true)
    offline.prepare.mockRejectedValue(new Error('Unavailable'))
    offline.pack.mockResolvedValue(undefined)
    render(
      <GameStartup>
        <p>Menu ready</p>
      </GameStartup>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Continue online' }))
    expect(await screen.findByText('Menu ready')).toBeInTheDocument()
    expect(offline.pack).toHaveBeenCalledWith(true)
    expect(offline.protect).not.toHaveBeenCalled()
  })

  it('does not open the menu when the online pack cannot be verified', async () => {
    vi.stubEnv('PROD', true)
    offline.prepare.mockRejectedValue(new Error('Unavailable'))
    offline.pack.mockRejectedValue(new Error('Pack corrupt'))
    render(
      <GameStartup>
        <p>Menu ready</p>
      </GameStartup>,
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Continue online' }))
    expect(await screen.findByText('Pack corrupt')).toBeInTheDocument()
    expect(screen.queryByText('Menu ready')).not.toBeInTheDocument()
  })
})
