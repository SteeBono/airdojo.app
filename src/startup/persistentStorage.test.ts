// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { requestPersistentStorage } from './persistentStorage'

describe('offline persistence', () => {
  it('does not ask again when already granted', async () => {
    const storage = { persisted: vi.fn(async () => true), persist: vi.fn(async () => true) }
    expect(await requestPersistentStorage(storage)).toBe('granted')
    expect(storage.persist).not.toHaveBeenCalled()
  })
  it('returns the permission result', async () => {
    const persisted = async () => false
    expect(await requestPersistentStorage({ persisted, persist: async () => true })).toBe('granted')
    expect(await requestPersistentStorage({ persisted, persist: async () => false })).toBe('denied')
  })
  it('tolerates unsupported and failing browsers', async () => {
    expect(await requestPersistentStorage(undefined)).toBe('unsupported')
    expect(
      await requestPersistentStorage({
        persisted: async () => {
          throw new Error('blocked')
        },
        persist: async () => true,
      }),
    ).toBe('unavailable')
  })
})
