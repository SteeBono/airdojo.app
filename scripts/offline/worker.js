/* Generated into dist/airdojo-sw.js with an immutable manifest per build. */
const PREFIX = 'airdojo-game-'
const CACHE = PREFIX + manifest.version
const MANIFEST_URL = '/airdojo-assets.json'
const FILES = new Map(manifest.files.map((file) => [file.url, file]))
let preparing
let resetting = false

async function verified(response, file) {
  if (!response.ok || response.redirected) return false
  const bytes = await response.clone().arrayBuffer()
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hash = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  return bytes.byteLength === file.bytes && hash === file.sha256
}

/** A code-only update can reuse the previous immutable pack after checking its full hash. */
async function reusePack(file) {
  if (!/^\/airdojo\.[a-f0-9]{20}\.data$/.test(file.url)) return undefined
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || name === CACHE) continue
    try {
      const response = await caches.match(file.url, { cacheName: name })
      if (response && (await verified(response, file))) return response
    } catch {
      // A previous cache may be evicted during installation; use the network instead.
    }
  }
  return undefined
}

async function download(cache, file) {
  let response = await reusePack(file)
  if (!response) {
    // Cloudflare Pages redirects /index.html to /. Fetch the canonical shell URL,
    // but keep the manifest hash and offline cache key under /index.html.
    const downloadUrl = file.url === '/index.html' ? '/' : file.url
    response = await fetch(downloadUrl, { cache: 'reload', credentials: 'same-origin' })
    if (!response.ok || response.redirected)
      throw new Error(`Download failed: ${file.url} (${response.status})`)
    if (!(await verified(response, file)))
      throw new Error(`Asset version mismatch: ${file.url}. Reload when online.`)
  }
  if (resetting) throw new Error('Local data reset in progress')
  await cache.put(file.url, response)
}

async function prepare() {
  if (resetting) throw new Error('Local data reset in progress')
  const cache = await caches.open(CACHE)
  const existing = new Set((await cache.keys()).map((request) => new URL(request.url).pathname))
  const missing = manifest.files.filter((file) => !existing.has(file.url))
  let index = 0
  let failure
  async function run() {
    while (!failure && !resetting && index < missing.length) {
      const file = missing[index++]
      try {
        await download(cache, file)
      } catch (error) {
        failure = error
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, missing.length) }, run))
  if (failure) throw failure
  if (resetting) throw new Error('Local data reset in progress')
  await cache.put(
    MANIFEST_URL,
    new Response(JSON.stringify(manifest), {
      headers: { 'Content-Type': 'application/json' },
    }),
  )
}

function ensureAssets() {
  if (!preparing)
    preparing = prepare().finally(() => {
      preparing = undefined
    })
  return preparing
}

self.addEventListener('install', (event) => {
  // Do not skipWaiting: open tabs must keep their own bundle and asset pack.
  // A failed update leaves the previous worker and its cache intact.
  event.waitUntil(ensureAssets())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'AIRDOJO_PREPARE') {
    event.waitUntil(
      ensureAssets().then(
        () => event.ports[0]?.postMessage({ ok: true, version: manifest.version }),
        (error) => event.ports[0]?.postMessage({ ok: false, error: String(error) }),
      ),
    )
  }
  if (event.data?.type === 'AIRDOJO_ACTIVATE_UPDATE') {
    event.waitUntil(
      (async () => {
        const reply = (result) => event.ports[0]?.postMessage(result)
        try {
          if (resetting || !event.source?.id) throw new Error('Update is unavailable.')
          const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
          // Never replace the cache underneath another open game or training session.
          if (clients.some((client) => client.id !== event.source.id)) {
            reply({ ok: false, error: 'Close other AirDojo tabs or windows, then try again.' })
            return
          }
          // Client.url may reflect the document's initial URL rather than its SPA route.
          if (event.data.route !== '/') throw new Error('Return to the main menu before updating.')
          await ensureAssets()
          const currentClients = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
          })
          if (currentClients.some((client) => client.id !== event.source.id)) {
            reply({ ok: false, error: 'Close other AirDojo tabs or windows, then try again.' })
            return
          }
          if (!currentClients.some((client) => client.id === event.source.id)) {
            throw new Error('Return to the main menu before updating.')
          }
          await self.skipWaiting()
          reply({ ok: true })
        } catch (error) {
          reply({ ok: false, error: String(error) })
        }
      })(),
    )
  }
  if (event.data?.type === 'AIRDOJO_RESET') {
    resetting = true
    event.waitUntil(
      (async () => {
        try {
          await preparing
        } catch {
          /* A reset cancels new cache writes. */
        }
        event.ports[0]?.postMessage({ ok: true })
      })(),
    )
  }
})

/** Media elements often request byte ranges, even when the entire MP3 is cached. */
async function rangeResponse(response, range) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range)
  const body = await response.arrayBuffer()
  const length = body.byteLength
  if (!match || (!match[1] && !match[2]))
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${length}` } })
  const start = match[1] ? Number(match[1]) : Math.max(0, length - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(length - 1, Number(match[2])) : length - 1
  if (start >= length || end < start)
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${length}` } })
  const headers = new Headers(response.headers)
  headers.delete('Content-Encoding')
  headers.set('Content-Range', `bytes ${start}-${end}/${length}`)
  headers.set('Content-Length', String(end - start + 1))
  headers.set('Accept-Ranges', 'bytes')
  return new Response(body.slice(start, end + 1), { status: 206, headers })
}

const APP_ROUTES = new Set([
  '/',
  '/play',
  '/play/rings',
  '/garage',
  '/credits',
  '/learn',
  '/practice',
  '/progress',
  '/settings',
  '/dev',
  '/recovery',
])
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (resetting || request.method !== 'GET' || url.origin !== self.location.origin) return
  const navigation =
    request.mode === 'navigate' && APP_ROUTES.has(url.pathname.replace(/\/+$/, '') || '/')
  const path = navigation ? '/index.html' : url.pathname
  if (!navigation && !FILES.has(path) && path !== MANIFEST_URL) return
  event.respondWith(
    (async () => {
      // Do not open a new cache in the fetch handler: reset must not recreate it.
      const response = await caches.match(path, { cacheName: CACHE })
      if (!response) return fetch(request)
      const range = request.headers.get('Range')
      return range ? rangeResponse(response, range) : response
    })(),
  )
})
