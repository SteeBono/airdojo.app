interface AssetManifest {
  version: string
  files: { url: string; bytes: number }[]
}

export interface DownloadProgress {
  downloaded: number
  total: number
}

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

function requestPreparation(worker: ServiceWorker, version: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel()
    const timer = window.setTimeout(() => {
      channel.port1.close()
      reject(new Error('Asset preparation timed out.'))
    }, 300_000)
    channel.port1.onmessage = (
      event: MessageEvent<{ ok: boolean; error?: string; version?: string }>,
    ) => {
      window.clearTimeout(timer)
      channel.port1.close()
      if (event.data.ok && event.data.version === version) resolve()
      else
        reject(
          new Error(
            event.data.error ?? 'Asset version changed. Close other AirDojo tabs and reload.',
          ),
        )
    }
    worker.postMessage({ type: 'AIRDOJO_PREPARE' }, [channel.port2])
  })
}

/** Production only. Vite HMR must never be served from a service worker. */
export async function prepareOfflineAssets(
  onProgress: (progress: DownloadProgress) => void,
): Promise<void> {
  if (!('serviceWorker' in navigator) || !('caches' in window)) {
    throw new Error(
      'Offline storage is unavailable in this browser. You can still continue online.',
    )
  }
  const response = await fetch('/airdojo-assets.json', { cache: 'no-cache' })
  if (!response.ok) throw new Error('Asset manifest unavailable.')
  const manifest = (await response.json()) as AssetManifest
  const total = manifest.files.reduce((sum, file) => sum + file.bytes, 0)
  const cacheName = `airdojo-game-${manifest.version}`
  const existing = await navigator.serviceWorker.getRegistration('/')
  const registration = existing?.active
    ? existing
    : await navigator.serviceWorker.register('/airdojo-sw.js', { updateViaCache: 'none' })
  // A new worker installs beside the active version. Its cache is not used by this tab.
  const deadline = Date.now() + 300_000
  let installation = registration.installing
  let preparation: Promise<void> | undefined
  let failure: unknown
  let prepared = false

  while (Date.now() < deadline) {
    installation ??= registration.installing
    if (!registration.active && installation?.state === 'redundant') {
      throw new Error('Asset installation failed. Retry while connected.')
    }
    const worker = navigator.serviceWorker.controller ?? registration.active
    if (worker?.state === 'activated' && !preparation) {
      preparation = requestPreparation(worker, manifest.version).then(
        () => {
          prepared = true
        },
        (error: unknown) => {
          failure = error
        },
      )
    }
    if (failure) throw failure
    const cache = (await caches.has(cacheName)) ? await caches.open(cacheName) : null
    const keys = new Set(
      ((await cache?.keys()) ?? []).map((request) => new URL(request.url).pathname),
    )
    const downloaded = manifest.files.reduce(
      (sum, file) => sum + (keys.has(file.url) ? file.bytes : 0),
      0,
    )
    onProgress({ downloaded, total })
    if (prepared && downloaded === total && !navigator.serviceWorker.controller) {
      throw new Error(
        'Offline files are downloaded. Reload this page normally to activate offline mode.',
      )
    }
    if (prepared && downloaded === total && navigator.serviceWorker.controller) {
      void registration.update().catch(() => {
        /* Offline or no update. */
      })
      return
    }
    await wait(200)
  }
  throw new Error('Offline preparation timed out. Reload or continue online.')
}
