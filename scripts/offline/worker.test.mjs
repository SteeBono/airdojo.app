import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash, webcrypto } from 'node:crypto'
import { runInNewContext } from 'node:vm'

const template = readFileSync(new URL('./worker.js', import.meta.url), 'utf8')
const origin = 'https://airdojo.test'
const packBytes = 'sample content-addressed asset pack'
const packUrl = `/airdojo.${createHash('sha256').update(packBytes).digest('hex').slice(0, 20)}.data`
const secondPackBytes = 'second content-addressed asset pack'
const secondPackUrl = `/airdojo.${createHash('sha256').update(secondPackBytes).digest('hex').slice(0, 20)}.data`
const assets = {
  [secondPackUrl]: secondPackBytes,
  [packUrl]: packBytes,
  '/index.html': '<html>game</html>',
  '/assets/game.js': 'game',
  '/assets/PracticeRoute-abc.js': 'training',
  '/assets/RingsSession-def.js': 'rings',
  '/assets/shared-ghi.js': 'shared',
  '/audio/music/song.mp3': '0123456789',
}

function harness() {
  const stores = new Map()
  const handlers = new Map()
  let online = true
  const redirects = new Set(['/index.html'])
  const downloads = []
  let claimed = false
  let skipped = false
  let clients = [{ id: 'main', url: `${origin}/` }]
  const absolute = (path) => new URL(typeof path === 'string' ? path : path.url, origin).href
  const cache = (name) => {
    if (!stores.has(name)) stores.set(name, new Map())
    const entries = stores.get(name)
    return {
      keys: async () => Array.from(entries.keys(), (url) => ({ url })),
      put: async (path, response) => entries.set(absolute(path), response.clone()),
      delete: async (path) => entries.delete(absolute(path)),
      match: async (path) => entries.get(absolute(path))?.clone(),
    }
  }
  const manifest = {
    version: 'test',
    files: Object.entries(assets).map(([url, body]) => ({
      url,
      bytes: Buffer.byteLength(body),
      sha256: createHash('sha256').update(body).digest('hex'),
    })),
  }
  const files = { ...assets, '/': assets['/index.html'] }
  const caches = {
    open: async (name) => cache(name),
    keys: async () => Array.from(stores.keys()),
    delete: async (name) => stores.delete(name),
    match: async (path, { cacheName }) =>
      stores.has(cacheName) ? cache(cacheName).match(path) : undefined,
  }
  runInNewContext(template, {
    manifest,
    caches,
    Response,
    Headers,
    URL,
    Uint8Array,
    crypto: webcrypto,
    fetch: async (request) => {
      if (!online) throw new Error('offline')
      const path = new URL(absolute(request)).pathname
      downloads.push(path)
      const response = new Response(files[path] ?? 'not found', {
        status: path in files ? 200 : 404,
      })
      if (redirects.has(path)) Object.defineProperty(response, 'redirected', { value: true })
      return response
    },
    self: {
      location: { origin },
      clients: {
        claim: async () => {
          claimed = true
        },
        matchAll: async () => clients,
      },
      skipWaiting: async () => {
        skipped = true
      },
      addEventListener: (type, handler) => handlers.set(type, handler),
    },
  })
  function lifecycle(type) {
    let promise
    handlers.get(type)({
      waitUntil: (p) => {
        promise = p
      },
    })
    return promise
  }
  function request(path, { range, navigate = false } = {}) {
    let promise
    handlers.get('fetch')({
      request: {
        url: absolute(path),
        method: 'GET',
        mode: navigate ? 'navigate' : 'cors',
        headers: new Headers(range ? { Range: range } : {}),
      },
      respondWith: (p) => {
        promise = p
      },
    })
    return promise
  }
  function message(type, source = clients[0], route = new URL(source.url).pathname) {
    let promise
    let answer
    handlers.get('message')({
      data: { type, route },
      source,
      ports: [
        {
          postMessage: (result) => {
            answer = result
          },
        },
      ],
      waitUntil: (p) => {
        promise = p
      },
    })
    return promise.then(() => answer)
  }
  return {
    caches,
    cache,
    files,
    downloads,
    redirects,
    lifecycle,
    request,
    message,
    offline: () => {
      online = false
    },
    claimed: () => claimed,
    skipped: () => skipped,
    setClients: (next) => {
      clients = next
    },
  }
}

test('precaches complete pack, deletes older AirDojo cache only on activation, and serves offline SPA routes', async () => {
  const h = harness()
  h.cache('airdojo-game-old')
  h.cache('unrelated')
  await h.lifecycle('install')
  assert.deepEqual((await h.caches.keys()).sort(), [
    'airdojo-game-old',
    'airdojo-game-test',
    'unrelated',
  ])
  await h.lifecycle('activate')
  assert(h.claimed())
  assert.deepEqual((await h.caches.keys()).sort(), ['airdojo-game-test', 'unrelated'])
  h.offline()
  for (const path of [
    '/',
    '/play',
    '/play/rings',
    '/garage',
    '/credits',
    '/learn',
    '/practice?mode=arena',
    '/progress',
    '/settings',
    '/dev',
    '/recovery',
  ]) {
    assert.equal(
      await (await h.request(path, { navigate: true })).text(),
      assets['/index.html'],
      path,
    )
  }
  assert.equal(h.request('/unrelated', { navigate: true }), undefined)
  assert.equal(await (await h.request('/assets/game.js')).text(), 'game')
  assert.equal((await (await h.request('/airdojo-assets.json')).json()).version, 'test')
  assert.equal((await h.message('AIRDOJO_PREPARE')).ok, true)
})

test('supports partial and suffix MP3 byte ranges from cache', async () => {
  const h = harness()
  await h.lifecycle('install')
  h.offline()
  const response = await h.request('/audio/music/song.mp3', { range: 'bytes=2-5' })
  assert.equal(response.status, 206)
  assert.equal(await response.text(), '2345')
  assert.equal(response.headers.get('content-range'), 'bytes 2-5/10')
  assert.equal(
    await (await h.request('/audio/music/song.mp3', { range: 'bytes=-3' })).text(),
    '789',
  )
  assert.equal((await h.request('/audio/music/song.mp3', { range: 'bytes=20-30' })).status, 416)
})

test('rejects mismatched deployment bytes without replacing previous cache', async () => {
  const h = harness()
  h.cache('airdojo-game-old')
  h.files['/assets/game.js'] = 'wrong'
  await assert.rejects(h.lifecycle('install'), /version mismatch/)
  assert((await h.caches.keys()).includes('airdojo-game-old'))
})

test('repairs a missing cache entry online and stops intercepting after reset', async () => {
  const h = harness()
  await h.lifecycle('install')
  await h.cache('airdojo-game-test').delete('/assets/game.js')
  assert.equal((await h.message('AIRDOJO_PREPARE')).ok, true)
  assert.equal(await (await h.request('/assets/game.js')).text(), 'game')
  assert.equal((await h.message('AIRDOJO_RESET')).ok, true)
  assert.equal(h.request('/assets/game.js'), undefined)
})

test('updates only on explicit request from a single main-menu window', async () => {
  const h = harness()
  h.cache('airdojo-game-old')
  await h.lifecycle('install')
  assert.equal(h.skipped(), false)
  assert.equal((await h.message('AIRDOJO_ACTIVATE_UPDATE')).ok, true)
  assert.equal(h.skipped(), true)
  assert((await h.caches.keys()).includes('airdojo-game-old'))
})

test('does not activate an update while another window is open', async () => {
  const h = harness()
  await h.lifecycle('install')
  h.setClients([
    { id: 'main', url: `${origin}/` },
    { id: 'training', url: `${origin}/practice` },
  ])
  const result = await h.message('AIRDOJO_ACTIVATE_UPDATE')
  assert.equal(result.ok, false)
  assert.match(result.error, /Close other/)
  assert.equal(h.skipped(), false)
})

test('does not activate an update from gameplay', async () => {
  const h = harness()
  await h.lifecycle('install')
  h.setClients([{ id: 'main', url: `${origin}/practice` }])
  assert.equal((await h.message('AIRDOJO_ACTIVATE_UPDATE')).ok, false)
  assert.equal(h.skipped(), false)
})

test('supports returning to the main menu after a direct SPA gameplay link', async () => {
  const h = harness()
  await h.lifecycle('install')
  const client = { id: 'main', url: `${origin}/practice` }
  h.setClients([client])
  assert.equal((await h.message('AIRDOJO_ACTIVATE_UPDATE', client, '/')).ok, true)
  assert.equal(h.skipped(), true)
})

test('serves previously unrequested lazy modules and their shared chunks offline', async () => {
  const h = harness()
  await h.lifecycle('install')
  await h.lifecycle('activate')
  h.offline()
  for (const path of [
    '/assets/PracticeRoute-abc.js',
    '/assets/RingsSession-def.js',
    '/assets/shared-ghi.js',
  ]) {
    assert.equal(await (await h.request(path)).text(), assets[path])
  }
})

test('reuses unchanged content-addressed pack across code-only updates', async () => {
  const h = harness()
  await h.cache('airdojo-game-old').put(packUrl, new Response(packBytes))
  await h.lifecycle('install')
  assert(!h.downloads.includes(packUrl))
  assert((await h.caches.keys()).includes('airdojo-game-old'))
  h.offline()
  assert.equal(await (await h.request(packUrl)).text(), packBytes)
})

test('does not trust a corrupt prior pack even if the filename matches', async () => {
  const h = harness()
  await h.cache('airdojo-game-old').put(packUrl, new Response('corrupt'))
  await h.lifecycle('install')
  assert(h.downloads.includes(packUrl))
  assert.equal(await (await h.request(packUrl)).text(), packBytes)
})

test('fails an update when a new pack cannot be verified', async () => {
  const h = harness()
  await h
    .cache('airdojo-game-old')
    .put('/airdojo.00000000000000000000.data', new Response('old pack'))
  h.files[packUrl] = 'incorrect new pack'
  await assert.rejects(h.lifecycle('install'), /version mismatch/)
  assert((await h.caches.keys()).includes('airdojo-game-old'))
})

test('downloads the canonical root shell without following the index.html redirect', async () => {
  const h = harness()
  await h.lifecycle('install')
  assert(h.downloads.includes('/'))
  assert(!h.downloads.includes('/index.html'))
  h.offline()
  assert.equal(
    await (await h.request('/practice', { navigate: true })).text(),
    assets['/index.html'],
  )
  assert.equal(await (await h.request('/index.html')).text(), assets['/index.html'])
})

test('rejects a root shell that does not match the index.html manifest hash', async () => {
  const h = harness()
  h.files['/'] = '<html>wrong build</html>'
  await assert.rejects(h.lifecycle('install'), /version mismatch: \/index.html/)
})

test('still rejects redirected runtime assets', async () => {
  const h = harness()
  h.redirects.add('/assets/game.js')
  await assert.rejects(h.lifecycle('install'), /Download failed: \/assets\/game.js/)
})

test('reuses each unchanged pack independently and downloads only missing packs', async () => {
  const h = harness()
  await h.cache('airdojo-game-old').put(packUrl, new Response(packBytes))
  await h.lifecycle('install')
  assert(!h.downloads.includes(packUrl))
  assert(h.downloads.includes(secondPackUrl))
  h.offline()
  assert.equal(await (await h.request(packUrl)).text(), packBytes)
  assert.equal(await (await h.request(secondPackUrl)).text(), secondPackBytes)
})

test('does not publish the new manifest when a later pack fails integrity', async () => {
  const h = harness()
  const previous = h.cache('airdojo-game-old')
  await previous.put(packUrl, new Response(packBytes))
  h.files[secondPackUrl] = 'invalid pack'
  await assert.rejects(h.lifecycle('install'), /version mismatch/)
  assert.equal(await h.cache('airdojo-game-test').match('/airdojo-assets.json'), undefined)
  assert.equal(await (await previous.match(packUrl)).text(), packBytes)
  assert.equal(h.claimed(), false)
})
