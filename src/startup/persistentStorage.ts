export type PersistenceStatus = 'granted' | 'denied' | 'unsupported' | 'unavailable'

/** Best effort: a browser may refuse, prompt, or not expose this API at all. */
export async function requestPersistentStorage(
  storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined,
): Promise<PersistenceStatus> {
  if (!storage || typeof storage.persist !== 'function') return 'unsupported'
  try {
    if (typeof storage.persisted === 'function' && (await storage.persisted())) return 'granted'
    return (await storage.persist()) ? 'granted' : 'denied'
  } catch {
    return 'unavailable'
  }
}

let request: Promise<PersistenceStatus> | undefined

/** One request per document, including React StrictMode's repeated startup effect. */
export function protectOfflineStorage(): Promise<PersistenceStatus> {
  request ??= requestPersistentStorage(navigator.storage)
  return request
}
