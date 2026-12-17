import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearStorage,
  isAirDojoData,
  isDedicatedAirDojoHost,
  resetLocalData,
  resetSettingsOnly,
} from './resetLocalData'
import { SETTINGS_STORAGE_KEY } from '@/persistence/storageKeys'

vi.mock('@/persistence/db', () => ({ db: { close: vi.fn() } }))

describe('local data recovery', () => {
  afterEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    vi.unstubAllGlobals()
  })

  it('restores settings without touching other local data', () => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, 'settings')
    localStorage.setItem('AirDojo-other', 'keep')
    resetSettingsOnly()
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem('AirDojo-other')).toBe('keep')
  })

  it('preserves unrelated keys on shared origins', () => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, 'settings')
    localStorage.setItem('AirDojo-extra', 'cache')
    localStorage.setItem('another-project', 'keep')
    clearStorage(localStorage, false)
    expect(localStorage.length).toBe(1)
    expect(localStorage.getItem('another-project')).toBe('keep')
  })

  it('clears all storage on dedicated production hosts only', () => {
    expect(isDedicatedAirDojoHost('airdojo.app')).toBe(true)
    expect(isDedicatedAirDojoHost('www.airdojo.app')).toBe(true)
    expect(isDedicatedAirDojoHost('localhost')).toBe(false)
    expect(isDedicatedAirDojoHost('airdojo.app.example.com')).toBe(false)
    expect(isAirDojoData('unrelated', false)).toBe(false)
    expect(isAirDojoData('unrelated', true)).toBe(true)
    localStorage.setItem('any-key', 'value')
    clearStorage(localStorage, true)
    expect(localStorage.length).toBe(0)
  })

  it('removes the app database and named caches on localhost', async () => {
    const deleted: string[] = []
    const cacheDelete = vi.fn(async () => true)
    vi.stubGlobal('caches', {
      keys: async () => ['AirDojo-assets', 'another-project'],
      delete: cacheDelete,
    })
    vi.stubGlobal('indexedDB', {
      databases: async () => [{ name: 'AirDojo' }, { name: 'another-project' }],
      deleteDatabase(name: string) {
        deleted.push(name)
        const request = { onsuccess: () => {} }
        queueMicrotask(() => request.onsuccess())
        return request
      },
    })
    localStorage.setItem(SETTINGS_STORAGE_KEY, 'settings')
    sessionStorage.setItem('AirDojo-session', 'session')
    expect(await resetLocalData()).toEqual([])
    expect(deleted).toEqual(['AirDojo'])
    expect(cacheDelete).toHaveBeenCalledWith('AirDojo-assets')
    expect(cacheDelete).not.toHaveBeenCalledWith('another-project')
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull()
    expect(sessionStorage.getItem('AirDojo-session')).toBeNull()
  })

  it('reports a blocked database instead of claiming a successful reset', async () => {
    vi.stubGlobal('indexedDB', {
      deleteDatabase() {
        const request = { onblocked: () => {} }
        queueMicrotask(() => request.onblocked())
        return request
      },
    })
    localStorage.setItem(SETTINGS_STORAGE_KEY, 'settings')
    const failures = await resetLocalData()
    expect(failures).toEqual([
      { area: 'Training progress', message: 'Close other AirDojo tabs before retrying.' },
    ])
    expect(localStorage.getItem(SETTINGS_STORAGE_KEY)).toBeNull()
  })
})
