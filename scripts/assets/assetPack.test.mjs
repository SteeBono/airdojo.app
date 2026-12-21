import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
  copyFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import {
  writeAssetPack as buildPack,
  auditAssetSource,
  REQUIRED_ASSETS,
  assertMigratedAssets,
  assertSelfContainedGlb,
} from './build.ts'
import { createAssetDevMiddleware } from './devMiddleware.ts'
import { writeOfflineBuild } from '../offline/build.ts'
import { AssetPackReader } from '../../src/assets/assetPackReader.ts'
import { loadAssetPack } from '../../src/assets/assetPackLoader.ts'
import {
  ASSET_PACK_HEADER_SIZE,
  assetMimeType,
  decodeAssetPackHeader,
  decodeAssetPackIndex,
  encodeAssetPackHeader,
} from '../../src/assets/assetPackFormat.ts'

// Fixtures deliberately omit audio. Keep their diagnostics separate from production builds.
const quiet = { log() {}, info() {}, warn() {} }
const writeAssetPack = (source, output, maxBytes, logger = quiet) =>
  buildPack(source, output, maxBytes, logger)

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const put = (root, path, bytes) => {
  const target = join(root, path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, bytes)
}
function glb(document = {}) {
  const text = JSON.stringify({ asset: { version: '2.0' }, ...document })
  const json = Buffer.from(text.padEnd(Math.ceil(text.length / 4) * 4, ' '))
  const header = Buffer.alloc(20)
  header.write('glTF')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(20 + json.length, 8)
  header.writeUInt32LE(json.length, 12)
  header.writeUInt32LE(0x4e4f534a, 16)
  return Buffer.concat([header, json])
}
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'airdojo-pack-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const src = join(root, 'assets-src')
  const dist = join(root, 'dist')
  for (const path of REQUIRED_ASSETS) put(src, path, path.endsWith('.glb') ? glb() : path)
  put(src, 'audio/music/bodleasons-adrenaline-lover.mp3', '0123456789')
  put(src, 'models/brixen/masks/source.png', 'source art')
  put(src, 'models/brixen/skins/cartoon-yellow.webp', 'unconfigured skin')
  put(src, 'audio/music/unused.mp3', 'unconfigured audio')
  put(src, 'models/brixen/presets/source.json', '{}')
  put(src, 'models/brixen/generate-skin.py', 'source script')
  put(src, 'audio/engines/License.txt', 'local license')
  return { root, src, dist }
}
function makePack(t) {
  const f = fixture(t)
  const [build] = writeAssetPack(f.src, f.dist)
  return { ...f, build, bytes: readFileSync(join(f.dist, build.filename)) }
}

test('runtime inclusion policy rejects authoring files and unsafe paths', () => {
  assert.equal(assetMimeType('/models/brixen/scene.glb'), 'model/gltf-binary')
  assert.equal(assetMimeType('/models/brixen/skins/blue.webp'), 'image/webp')
  assert.equal(assetMimeType('/audio/music/bodleasons-adrenaline-lover.mp3'), 'audio/mpeg')
  assert.equal(assetMimeType('/environment/studio_small_03_1k.hdr'), 'application/octet-stream')
  for (const path of [
    '/models/../a.glb',
    '/models//a.glb',
    '/models/a\\b.glb',
    '/models/a/masks/body.png',
    '/audio/License.txt',
    '/models/a.gltf',
    '/environment/a.hdr?x',
    '/assets-src/models/a.glb',
  ]) {
    assert.equal(assetMimeType(path), undefined, path)
  }
})

test('pack is deterministic, excludes source artwork and round-trips every byte', async (t) => {
  const { src, dist, build, bytes } = makePack(t)
  assert.equal(digest(bytes), build.sha256)
  assert.equal(build.filename, `airdojo.${build.sha256.slice(0, 20)}.data`)
  assert.equal(writeAssetPack(src, dist)[0].sha256, build.sha256)
  const reader = await AssetPackReader.open(new Blob([bytes]))
  t.after(() => reader.dispose())
  assert.equal(build.entries.length, REQUIRED_ASSETS.length + 1)
  for (const entry of build.entries) {
    const slice = reader.slice(entry.path)
    assert.equal(slice.type, entry.mimeType)
    assert.equal(slice.size, entry.length)
    assert.equal(digest(Buffer.from(await slice.arrayBuffer())), entry.sha256)
    assert.deepEqual(
      Buffer.from(await slice.arrayBuffer()),
      readFileSync(join(src, entry.path.slice(1))),
    )
  }
  assert.equal(reader.has('/models/brixen/masks/source.png'), false)
  assert.equal(reader.has('/models/brixen/skins/cartoon-yellow.webp'), false)
  assert.equal(reader.has('/audio/music/unused.mp3'), false)
  assert.throws(() => reader.slice('/audio/missing.wav'), /Missing packed asset/)
  const url = reader.url('/environment/studio_small_03_1k.hdr')
  assert.equal(reader.url('/environment/studio_small_03_1k.hdr'), url)
  assert(url.endsWith('#.hdr'))
  assert.equal(await (await fetch(url)).text(), 'environment/studio_small_03_1k.hdr')
  reader.dispose()
  await assert.rejects(fetch(url))
  assert.throws(() => reader.url('/environment/studio_small_03_1k.hdr'), /disposed/)
})

test('changing a runtime asset changes pack identity; changing source art does not', (t) => {
  const { src, dist, build } = makePack(t)
  put(src, 'models/brixen/masks/source.png', 'updated art')
  put(src, 'audio/music/unused.mp3', 'updated unconfigured audio')
  assert.equal(writeAssetPack(src, dist)[0].filename, build.filename)
  put(src, 'audio/music/bodleasons-adrenaline-lover.mp3', 'changed audio')
  const [updated] = writeAssetPack(src, dist)
  assert.notEqual(updated.filename, build.filename)
  assert(!existsSync(join(dist, build.filename)))
})

test('missing core model, invalid GLB, external resources and case collisions fail the build', (t) => {
  const { src, dist } = fixture(t)
  assert.throws(
    () => assertSelfContainedGlb(glb({ images: [{ uri: 'external.png' }] }), 'bad.glb'),
    /embed/,
  )
  assert.throws(() => assertSelfContainedGlb(Buffer.from('not glb'), 'bad.glb'), /Invalid GLB/)
  put(src, 'audio/music/BODLEASONS-ADRENALINE-LOVER.mp3', 'collision')
  // Windows may treat these as the same file, so the pure index test below also checks collisions.
  if (process.platform !== 'win32' && process.platform !== 'darwin') {
    assert.throws(() => writeAssetPack(src, dist), /Invalid asset pack entry/)
    rmSync(join(src, 'audio/music/BODLEASONS-ADRENALINE-LOVER.mp3'))
  }
  rmSync(join(src, REQUIRED_ASSETS[0]))
  assert.throws(() => writeAssetPack(src, dist), /missing assets-src/)
})

test('rejects invalid header, unsupported version, index bounds, overlaps and truncated payload', async (t) => {
  const { bytes, build } = makePack(t)
  for (const position of [0, 8, 12]) {
    const corrupt = Buffer.from(bytes)
    corrupt[position] ^= 0xff
    await assert.rejects(AssetPackReader.open(new Blob([corrupt])))
  }
  await assert.rejects(
    AssetPackReader.open(new Blob([bytes.subarray(0, -1)])),
    /Invalid asset pack/,
  )
  const indexLength = decodeAssetPackHeader(bytes.subarray(0, ASSET_PACK_HEADER_SIZE), bytes.length)
  const payload = bytes.subarray(ASSET_PACK_HEADER_SIZE + indexLength)
  for (const mutate of [
    (entries) => {
      entries[1].offset = entries[0].offset
    },
    (entries) => {
      entries[0].path = '/audio/../bad.wav'
    },
    (entries) => {
      entries[0].mimeType = 'text/html'
    },
    (entries) => {
      entries[0].sha256 = 'wrong'
    },
    (entries) => {
      entries[1].path = entries[0].path.toUpperCase()
    },
  ]) {
    const entries = structuredClone(build.entries)
    mutate(entries)
    const index = Buffer.from(JSON.stringify(entries))
    assert.throws(
      () => decodeAssetPackIndex(index, index.length + ASSET_PACK_HEADER_SIZE + payload.length),
      /Invalid asset pack entry/,
    )
    await assert.rejects(
      AssetPackReader.open(new Blob([encodeAssetPackHeader(index.length), index, payload])),
    )
  }
})

test('offline manifest includes one hashed pack plus lazy chunks, not individual media', (t) => {
  const { dist, build } = makePack(t)
  for (const path of [
    'index.html',
    'assets/wasm/rocketSim.mjs',
    'assets/wasm/rocketSim.wasm',
    'assets/lazy.js',
  ])
    put(dist, path, path)
  writeOfflineBuild(dist)
  const manifest = JSON.parse(readFileSync(join(dist, 'airdojo-assets.json'), 'utf8'))
  assert.equal(manifest.files.find((f) => f.url.endsWith('.data')).sha256, build.sha256)
  assert(manifest.files.some((f) => f.url === '/assets/lazy.js'))
  assert(!manifest.files.some((f) => /^\/(models|audio|environment)\//.test(f.url)))
  assert(existsSync(join(dist, 'airdojo-sw.js')))
})

test('reader uses exact verified offline cache and performs no second pack download', async (t) => {
  const { build, bytes } = makePack(t)
  const version = 'a'.repeat(20)
  const requests = []
  const manifest = {
    version,
    files: [{ url: `/${build.filename}`, bytes: build.bytes, sha256: build.sha256 }],
  }
  const reader = await loadAssetPack(
    false,
    async (path) => {
      requests.push(path)
      return Response.json(manifest)
    },
    {
      match: async (path, options) => {
        assert.equal(path, `/${build.filename}`)
        assert.equal(options.cacheName, `airdojo-game-${version}`)
        return new Response(bytes)
      },
    },
  )
  t.after(() => reader.dispose())
  assert.deepEqual(requests, ['/airdojo-assets.json'])
  assert.equal(
    await reader.slice('/audio/music/bodleasons-adrenaline-lover.mp3').text(),
    '0123456789',
  )
})

test('online fallback verifies SHA-256, rejects a corrupt same-length pack and missing manifest', async (t) => {
  const { build, bytes } = makePack(t)
  const manifest = {
    version: 'b'.repeat(20),
    files: [{ url: `/${build.filename}`, bytes: build.bytes, sha256: build.sha256 }],
  }
  const request = (body) => async (path) =>
    path === '/airdojo-assets.json' ? Response.json(manifest) : new Response(body)
  const reader = await loadAssetPack(true, request(bytes))
  reader.dispose()
  const corrupt = Buffer.from(bytes)
  corrupt[corrupt.length - 1] ^= 0xff
  await assert.rejects(loadAssetPack(true, request(corrupt)), /integrity check failed/)
  await assert.rejects(
    loadAssetPack(false, request(corrupt), { match: async () => undefined }),
    /integrity check failed/,
  )
  await assert.rejects(
    loadAssetPack(true, async () => Response.json({ version: manifest.version, files: [] })),
    /missing AirDojo asset pack/,
  )
})

test('development serves separate asset bytes, MIME types, HEAD and audio ranges without a pack', async (t) => {
  const { src } = fixture(t)
  const middleware = createAssetDevMiddleware(src)
  const server = createServer((req, res) => middleware(req, res, () => res.writeHead(418).end()))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const origin = `http://127.0.0.1:${server.address().port}`
  const response = await fetch(`${origin}/models/brixen/scene.glb`)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'model/gltf-binary')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), glb())
  const head = await fetch(`${origin}/audio/music/bodleasons-adrenaline-lover.mp3`, {
    method: 'HEAD',
  })
  assert.equal(head.headers.get('content-length'), '10')
  assert.equal(await head.text(), '')
  const range = await fetch(`${origin}/audio/music/bodleasons-adrenaline-lover.mp3`, {
    headers: { Range: 'bytes=2-5' },
  })
  assert.equal(range.status, 206)
  assert.equal(range.headers.get('content-range'), 'bytes 2-5/10')
  assert.equal(await range.text(), '2345')
  assert.equal(
    await (
      await fetch(`${origin}/audio/music/bodleasons-adrenaline-lover.mp3`, {
        headers: { Range: 'bytes=-3' },
      })
    ).text(),
    '789',
  )
  assert.equal(
    (
      await fetch(`${origin}/audio/music/bodleasons-adrenaline-lover.mp3`, {
        headers: { Range: 'bytes=20-30' },
      })
    ).status,
    416,
  )
  assert.equal((await fetch(`${origin}/models/brixen/masks/source.png`)).status, 404)
  assert.equal((await fetch(`${origin}/models/brixen/skins/cartoon-yellow.webp`)).status, 404)
  assert.equal((await fetch(`${origin}/audio/music/unused.mp3`)).status, 404)
  assert.equal((await fetch(`${origin}/audio/missing.wav`)).status, 404)
  assert.equal((await fetch(`${origin}/settings`)).status, 418)
})

test('migration preserves bytes, is repeatable and rejects collisions before any moves', (t) => {
  const { root } = fixture(t)
  const workspace = join(root, 'migration')
  const migration = join(workspace, 'scripts/assets/migrate.mjs')
  mkdirSync(dirname(migration), { recursive: true })
  copyFileSync(new URL('./migrate.mjs', import.meta.url), migration)
  put(workspace, 'public/models/model.glb', 'original model')
  put(workspace, 'public/audio/test.wav', 'original audio')
  put(workspace, 'public/environment/test.hdr', 'original hdr')
  put(workspace, 'assets-src/audio/local.wav', 'local replacement')
  const run = () => spawnSync(process.execPath, [migration], { encoding: 'utf8' })
  assert.throws(() => assertMigratedAssets(join(workspace, 'public')), /assets:migrate/)
  assert.notEqual(run().status, 0)
  assert(existsSync(join(workspace, 'public/models/model.glb')))
  assert.equal(
    readFileSync(join(workspace, 'assets-src/audio/local.wav'), 'utf8'),
    'local replacement',
  )
  rmSync(join(workspace, 'assets-src/audio'), { recursive: true })
  assert.equal(run().status, 0)
  assert.equal(run().status, 0)
  assert.equal(
    readFileSync(join(workspace, 'assets-src/models/model.glb'), 'utf8'),
    'original model',
  )
  assert.equal(readFileSync(join(workspace, 'assets-src/audio/test.wav'), 'utf8'), 'original audio')
  assert.equal(
    readFileSync(join(workspace, 'assets-src/environment/test.hdr'), 'utf8'),
    'original hdr',
  )
  assertMigratedAssets(join(workspace, 'public'))
})

test('catalog audit identifies unconfigured and authoring files without deleting them', (t) => {
  const { src, dist } = fixture(t)
  const audit = auditAssetSource(src)
  assert.deepEqual(audit.unconfigured, [
    'audio/music/unused.mp3',
    'models/brixen/skins/cartoon-yellow.webp',
  ])
  assert.deepEqual(audit.missingRequired, [])
  assert(audit.missingOptional.includes('audio/movement/dodge.wav'))
  assert(audit.authoring.includes('models/brixen/masks/source.png'))
  const warnings = []
  const exclusions = []
  buildPack(src, dist, undefined, {
    ...quiet,
    warn: (message) => warnings.push(message),
    info: (message) => exclusions.push(message),
  })
  assert.deepEqual(
    warnings,
    audit.missingOptional.map((path) => `[AirDojo] Optional audio unavailable: ${path}`),
  )
  assert.deepEqual(
    exclusions,
    audit.unconfigured.map((path) => `[AirDojo] Excluded unconfigured asset: ${path}`),
  )
  for (const path of [...audit.unconfigured, ...audit.authoring])
    assert(existsSync(join(src, path)))
})

test('all configured audio is included if installed, while absent audio remains optional', (t) => {
  const { src, dist } = fixture(t)
  const before = auditAssetSource(src)
  assert(before.missingOptional.length > 0)
  for (const path of before.missingOptional) put(src, path, path)
  const after = auditAssetSource(src)
  assert.deepEqual(after.missingOptional, [])
  const [build] = writeAssetPack(src, dist)
  assert.deepEqual(
    build.entries.map((entry) => entry.path.slice(1)),
    after.included,
  )
  assert.deepEqual(after.missingRequired, [])
})

test('multi-pack build is bounded, deterministic and removes stale packs', async (t) => {
  const { src, dist } = fixture(t)
  const limit = 4096
  const packs = writeAssetPack(src, dist, limit)
  assert(packs.length > 1)
  assert.deepEqual(writeAssetPack(src, dist, limit), packs)
  const blobs = packs.map((pack) => {
    const bytes = readFileSync(join(dist, pack.filename))
    assert(bytes.length <= limit)
    assert.equal(bytes.length, pack.bytes)
    assert.equal(digest(bytes), pack.sha256)
    return new Blob([bytes])
  })
  const reader = await AssetPackReader.openMany(blobs)
  t.after(() => reader.dispose())
  for (const path of auditAssetSource(src).included) {
    assert.deepEqual(
      Buffer.from(await reader.slice(`/${path}`).arrayBuffer()),
      readFileSync(join(src, path)),
    )
  }
  await assert.rejects(AssetPackReader.openMany([...blobs, blobs[0]]), /Duplicate packed asset/)
  await assert.rejects(AssetPackReader.openMany([]), /Missing asset packs/)
  const original = packs.map((pack) => pack.filename)
  const changedPath = packs[0].entries[0].path.slice(1)
  const old = readFileSync(join(src, changedPath))
  // The first entry in this fixture is audio; preserve byte count to preserve chunk boundaries.
  assert(changedPath.startsWith('audio/'))
  old[0] ^= 1
  put(src, changedPath, old)
  const changed = writeAssetPack(src, dist, limit)
  assert.notEqual(changed[0].filename, original[0])
  assert.deepEqual(
    changed.slice(1).map((pack) => pack.filename),
    original.slice(1),
  )
  assert(!existsSync(join(dist, original[0])))
  const [single] = writeAssetPack(src, dist)
  for (const pack of changed) assert(!existsSync(join(dist, pack.filename)))
  assert(existsSync(join(dist, single.filename)))
})

test('rejects an asset exceeding the pack limit including header and index', (t) => {
  const { src, dist } = fixture(t)
  put(src, 'audio/music/bodleasons-adrenaline-lover.mp3', Buffer.alloc(4096))
  assert.throws(
    () => writeAssetPack(src, dist, 4096),
    /Asset cannot fit in a single pack.*audio\/music/,
  )
  assert(!existsSync(dist))
})

test('loads every manifest pack from the exact cache or verified fallback and rejects incomplete sets', async (t) => {
  const { src, dist } = fixture(t)
  const packs = writeAssetPack(src, dist, 4096)
  for (const path of ['index.html', 'assets/wasm/rocketSim.mjs', 'assets/wasm/rocketSim.wasm'])
    put(dist, path, path)
  writeOfflineBuild(dist)
  const manifest = JSON.parse(readFileSync(join(dist, 'airdojo-assets.json'), 'utf8'))
  const packFiles = manifest.files.filter((file) => file.url.endsWith('.data'))
  assert.equal(packFiles.length, packs.length)
  const bodies = new Map(
    packs.map((pack) => [`/${pack.filename}`, readFileSync(join(dist, pack.filename))]),
  )
  const requests = []
  const request = async (path) => {
    requests.push(path)
    return path === '/airdojo-assets.json'
      ? Response.json(manifest)
      : new Response(bodies.get(path))
  }
  const cache = {
    match: async (path, options) => {
      assert.equal(options.cacheName, `airdojo-game-${manifest.version}`)
      return new Response(bodies.get(path))
    },
  }
  const cached = await loadAssetPack(false, request, cache)
  assert.deepEqual(requests, ['/airdojo-assets.json'])
  for (const path of auditAssetSource(src).included) assert(cached.has(`/${path}`))
  cached.dispose()
  requests.length = 0
  const online = await loadAssetPack(true, request)
  assert.deepEqual(requests, ['/airdojo-assets.json', ...packFiles.map((file) => file.url)])
  online.dispose()
  const last = packFiles.at(-1).url
  const mixed = await loadAssetPack(false, request, {
    match: async (path) => (path === last ? undefined : new Response(bodies.get(path))),
  })
  mixed.dispose()
  const corrupt = Buffer.from(bodies.get(last))
  corrupt[corrupt.length - 1] ^= 1
  bodies.set(last, corrupt)
  await assert.rejects(loadAssetPack(true, request), /integrity check failed/)
  bodies.delete(last)
  await assert.rejects(loadAssetPack(true, request), /size mismatch/)
  manifest.files.push(packFiles[0])
  await assert.rejects(loadAssetPack(true, request), /Invalid or missing/)
})
