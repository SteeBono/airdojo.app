import { ASSET_PACK_PATH, ASSET_SHA256, MAX_ASSET_PACK_BYTES } from './assetPackFormat.ts'
import { AssetPackReader } from './assetPackReader.ts'

interface PackedFile {
  url: string
  bytes: number
  sha256: string
}

function readPackFiles(manifest: unknown): { packs: PackedFile[]; version: string } {
  if (!manifest || typeof manifest !== 'object') throw new Error('Invalid offline manifest.')
  const { files, version } = manifest as { files?: unknown; version?: unknown }
  if (!Array.isArray(files) || typeof version !== 'string' || !/^[a-f0-9]{20}$/.test(version))
    throw new Error('Invalid offline manifest files or version.')
  const packs = files.filter(
    (file): file is PackedFile =>
      !!file &&
      typeof file === 'object' &&
      typeof file.url === 'string' &&
      ASSET_PACK_PATH.test(file.url),
  )
  if (
    !packs.length ||
    new Set(packs.map((pack) => pack.url)).size !== packs.length ||
    packs.some(
      (pack) =>
        !Number.isSafeInteger(pack.bytes) ||
        pack.bytes <= 0 ||
        pack.bytes > MAX_ASSET_PACK_BYTES ||
        typeof pack.sha256 !== 'string' ||
        !ASSET_SHA256.test(pack.sha256) ||
        pack.url !== `/airdojo.${pack.sha256.slice(0, 20)}.data`,
    )
  )
    throw new Error('Invalid or missing AirDojo asset pack. Reload when online.')
  return { packs, version }
}

/** The worker owns normal downloads. Read its exact versioned cache directly; if unavailable,
 *  verify the network fallback before exposing any asset from the complete pack set. */
export async function loadAssetPack(
  verifyOnline: boolean,
  request: typeof fetch = fetch,
  storage: Pick<CacheStorage, 'match'> | undefined = globalThis.caches,
): Promise<AssetPackReader> {
  const manifestResponse = await request('/airdojo-assets.json', { cache: 'no-cache' })
  if (!manifestResponse.ok) throw new Error('Asset manifest unavailable.')
  const { packs, version } = readPackFiles(await manifestResponse.json())
  const blobs: Blob[] = []
  // Read sequentially: online verification materializes at most one pack at a time.
  for (const pack of packs) {
    let response: Response | undefined
    if (!verifyOnline && storage) {
      try {
        response = await storage.match(pack.url, { cacheName: `airdojo-game-${version}` })
      } catch {
        // Cache storage might have been evicted or become unavailable.
      }
    }
    const fromVerifiedCache = !!response
    response ??= await request(pack.url)
    if (!response.ok || response.redirected)
      throw new Error(`Asset pack unavailable: ${response.status}`)
    const blob = await response.blob()
    if (blob.size !== pack.bytes) throw new Error('Asset pack size mismatch. Reload when online.')
    if (!fromVerifiedCache) {
      if (!globalThis.crypto?.subtle)
        throw new Error('Asset verification requires HTTPS or localhost.')
      const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
      const hash = Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('')
      if (hash !== pack.sha256)
        throw new Error('Asset pack integrity check failed. Reload when online.')
    }
    blobs.push(blob)
  }
  return AssetPackReader.openMany(blobs)
}
