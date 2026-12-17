import { afterEach, describe, expect, it, vi } from 'vitest'

const loader = vi.hoisted(() => ({ load: vi.fn() }))
vi.mock('./assetPackLoader', () => ({ loadAssetPack: loader.load }))

afterEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  vi.unstubAllEnvs()
})

describe('asset resolver', () => {
  it('uses the original URL in development and does not initialize a pack', async () => {
    vi.stubEnv('PROD', false)
    const resolver = await import('./assetResolver')
    await resolver.prepareRuntimeAssets()
    expect(resolver.resolveAssetUrl('/models/brixen/scene.glb')).toBe('/models/brixen/scene.glb')
    expect(resolver.hasRuntimeAsset('/audio/music/test.mp3')).toBe(true)
    expect(loader.load).not.toHaveBeenCalled()
  })

  it('shares initialization and the same logical asset URL in production', async () => {
    vi.stubEnv('PROD', true)
    const pack = {
      has: vi.fn((path: string) => path === '/models/brixen/scene.glb'),
      url: vi.fn(() => 'blob:example#.glb'),
    }
    loader.load.mockResolvedValue(pack)
    const resolver = await import('./assetResolver')
    expect(() => resolver.resolveAssetUrl('/models/brixen/scene.glb')).toThrow('not initialized')
    await Promise.all([resolver.prepareRuntimeAssets(), resolver.prepareRuntimeAssets()])
    expect(loader.load).toHaveBeenCalledOnce()
    expect(resolver.resolveAssetUrl('/models/brixen/scene.glb')).toBe('blob:example#.glb')
    expect(resolver.hasRuntimeAsset('/audio/missing.wav')).toBe(false)
    expect(resolver.resolveAssetUrl('/icons/airdojo-192.png')).toBe('/icons/airdojo-192.png')
    await resolver.prepareRuntimeAssets()
    expect(loader.load).toHaveBeenCalledOnce()
  })

  it('can retry failed preparation and verify the online fallback', async () => {
    vi.stubEnv('PROD', true)
    loader.load.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce({})
    const resolver = await import('./assetResolver')
    await expect(resolver.prepareRuntimeAssets()).rejects.toThrow('Unavailable')
    await resolver.prepareRuntimeAssets(true)
    expect(loader.load).toHaveBeenLastCalledWith(true)
  })
})
