import { DATABASE_NAME, SETTINGS_STORAGE_KEY } from '@/persistence/storageKeys'
const APP_PREFIX = /^airdojo(?:[-_.:]|$)/i
const RESET_TIMEOUT_MS = 8000

export interface ResetFailure {
  area: string
  message: string
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(
      () => reject(new Error('Operation timed out. Close other AirDojo tabs and retry.')),
      RESET_TIMEOUT_MS,
    )
    promise.then(resolve, reject).finally(() => window.clearTimeout(timeout))
  })
}

export function isDedicatedAirDojoHost(hostname: string): boolean {
  return hostname === 'airdojo.app' || hostname === 'www.airdojo.app'
}

export function isAirDojoData(name: string, dedicatedHost: boolean): boolean {
  return dedicatedHost || APP_PREFIX.test(name)
}

export function clearStorage(storage: Storage, dedicatedHost: boolean): void {
  for (let index = storage.length - 1; index >= 0; index--) {
    const key = storage.key(index)
    if (key !== null && isAirDojoData(key, dedicatedHost)) storage.removeItem(key)
  }
}

export function resetSettingsOnly(): void {
  window.localStorage.removeItem(SETTINGS_STORAGE_KEY)
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.deleteDatabase(name)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error ?? new Error('Database deletion failed.'))
    request.onblocked = () => reject(new Error('Close other AirDojo tabs before retrying.'))
  })
}

async function clearDatabases(dedicatedHost: boolean): Promise<void> {
  if (!window.indexedDB) return
  const { db } = await import('@/persistence/db')
  db.close()

  const names = new Set([DATABASE_NAME])
  if (typeof window.indexedDB.databases === 'function') {
    for (const database of await window.indexedDB.databases()) {
      if (database.name && isAirDojoData(database.name, dedicatedHost)) names.add(database.name)
    }
  }

  await Promise.all(Array.from(names, deleteDatabase))
}

async function clearCaches(dedicatedHost: boolean): Promise<void> {
  if (!window.caches) return
  const names = await window.caches.keys()
  await Promise.all(
    names
      .filter((name) => isAirDojoData(name, dedicatedHost))
      .map((name) => window.caches.delete(name)),
  )
}

async function unregisterWorkers(dedicatedHost: boolean): Promise<void> {
  if (!navigator.serviceWorker) return
  const registrations = await navigator.serviceWorker.getRegistrations()
  await Promise.all(
    registrations.map(async (registration) => {
      const workers = [registration.installing, registration.waiting, registration.active]
      const ownWorkers = workers.filter(
        (worker): worker is ServiceWorker =>
          worker !== null && new URL(worker.scriptURL).pathname === '/airdojo-sw.js',
      )
      if (!dedicatedHost && ownWorkers.length === 0) return
      await Promise.all(
        ownWorkers.map(
          (worker) =>
            new Promise<void>((resolve) => {
              const channel = new MessageChannel()
              const timer = window.setTimeout(() => {
                channel.port1.close()
                resolve()
              }, 3000)
              channel.port1.onmessage = () => {
                window.clearTimeout(timer)
                channel.port1.close()
                resolve()
              }
              worker.postMessage({ type: 'AIRDOJO_RESET' }, [channel.port2])
            }),
        ),
      )
      await registration.unregister()
    }),
  )
}

function clearCookies(dedicatedHost: boolean): void {
  const paths = new Set(['/'])
  const segments = window.location.pathname.split('/').filter(Boolean)
  for (let index = 1; index <= segments.length; index++) {
    const path = `/${segments.slice(0, index).join('/')}`
    paths.add(path)
    paths.add(`${path}/`)
  }

  const names = document.cookie
    .split(';')
    .map((cookie) => cookie.split('=')[0]?.trim())
    .filter((name): name is string => !!name)
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  for (const name of names) {
    if (!isAirDojoData(name, dedicatedHost)) continue
    for (const path of paths) {
      const expired = `${name}=; Max-Age=0; Path=${path}${secure}`
      document.cookie = expired
      if (dedicatedHost) {
        document.cookie = `${expired}; Domain=${window.location.hostname}`
        document.cookie = `${expired}; Domain=airdojo.app`
      }
    }
  }

  if (
    document.cookie.split(';').some((cookie) => {
      const name = cookie.split('=')[0]?.trim()
      return !!name && isAirDojoData(name, dedicatedHost)
    })
  ) {
    throw new Error('Some cookies could not be removed. Clear site data in the browser settings.')
  }
}

/** Run outside the game layout, so no active renderer or progress writer remains mounted. */
export async function resetLocalData(): Promise<ResetFailure[]> {
  const dedicatedHost = isDedicatedAirDojoHost(window.location.hostname)
  const failures: ResetFailure[] = []

  async function attempt(area: string, operation: () => void | Promise<void>) {
    try {
      await withTimeout(Promise.resolve().then(operation))
    } catch (error) {
      failures.push({ area, message: errorMessage(error) })
    }
  }

  // Unregister before clearing caches to reduce the chance of a worker repopulating them.
  await attempt('Service workers', () => unregisterWorkers(dedicatedHost))
  await Promise.all([
    attempt('Local storage', () => clearStorage(window.localStorage, dedicatedHost)),
    attempt('Session storage', () => clearStorage(window.sessionStorage, dedicatedHost)),
    attempt('Training progress', () => clearDatabases(dedicatedHost)),
    attempt('Cache Storage', () => clearCaches(dedicatedHost)),
    attempt('Cookies', () => clearCookies(dedicatedHost)),
  ])

  return failures
}
