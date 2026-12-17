// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activateAudio, whenVehicleAudioAvailable } from './AudioActivation'
import { peekVehicleAudioContext, resumeVehicleAudio } from './VehicleAudioContext'

vi.mock('./VehicleAudioContext', () => ({
  peekVehicleAudioContext: vi.fn(),
  resumeVehicleAudio: vi.fn(),
}))

describe('deferred playback audio', () => {
  const context = { state: 'running' } as AudioContext

  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: false } })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('waits for activation before creating playback audio and starts a consumer only once', () => {
    const start = vi.fn()
    const unsubscribe = whenVehicleAudioAvailable(start)
    activateAudio()
    expect(resumeVehicleAudio).not.toHaveBeenCalled()
    expect(start).not.toHaveBeenCalled()

    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } })
    vi.mocked(resumeVehicleAudio).mockImplementation(() => {
      vi.mocked(peekVehicleAudioContext).mockReturnValue(context)
    })
    activateAudio()
    activateAudio()
    expect(start).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('initializes immediately if the shared playback context already exists', () => {
    vi.mocked(peekVehicleAudioContext).mockReturnValue(context)
    const start = vi.fn()
    const unsubscribe = whenVehicleAudioAvailable(start)
    expect(start).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('does not initialize a consumer that unmounted before activation', () => {
    const start = vi.fn()
    const unsubscribe = whenVehicleAudioAvailable(start)
    unsubscribe()
    vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } })
    vi.mocked(peekVehicleAudioContext).mockReturnValue(context)
    activateAudio()
    expect(start).not.toHaveBeenCalled()
  })
})
