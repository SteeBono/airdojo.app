/** Versioned, uncompressed container. Offsets are relative to the payload. */
export const ASSET_PACK_MAGIC = 'AIRDOJO\0'
export const ASSET_PACK_VERSION = 1
export const ASSET_PACK_HEADER_SIZE = 16
export const MAX_ASSET_INDEX_BYTES = 4 * 1024 * 1024
export const MAX_ASSET_PACK_BYTES = 20 * 1024 * 1024
export const ASSET_PACK_PATH = /^\/airdojo\.[a-f0-9]{20}\.data$/
export const ASSET_SHA256 = /^[a-f0-9]{64}$/

export interface AssetPackEntry {
  path: string
  offset: number
  length: number
  mimeType: string
  sha256: string
}

export interface AssetPackIndex {
  payloadOffset: number
  entries: AssetPackEntry[]
}

const MIME: Record<string, string> = {
  glb: 'model/gltf-binary',
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  hdr: 'application/octet-stream',
  exr: 'application/octet-stream',
}

export function isAssetNamespace(path: string): boolean {
  return /^\/(models|audio|environment)(\/|$)/.test(path)
}

/** Runtime files only; source art, presets, scripts and licenses stay in assets-src. */
export function assetMimeType(path: string): string | undefined {
  if (!isAssetNamespace(path)) return undefined
  const segments = path.slice(1).split('/')
  if (segments.some((part) => !/^[a-zA-Z0-9._-]+$/.test(part) || part === '.' || part === '..'))
    return undefined
  const extension = path.split('.').pop()?.toLowerCase() ?? ''
  const allowed = path.startsWith('/audio/')
    ? /^(wav|mp3|ogg|m4a)$/.test(extension)
    : path.startsWith('/environment/')
      ? /^(hdr|exr)$/.test(extension)
      : extension === 'glb' ||
        (/\/(skins|wheels)\/[^/]+$/.test(path) && /^(webp|png|jpg|jpeg)$/.test(extension))
  return allowed ? MIME[extension] : undefined
}

export function encodeAssetPackHeader(indexLength: number): Uint8Array {
  if (!Number.isSafeInteger(indexLength) || indexLength <= 0 || indexLength > MAX_ASSET_INDEX_BYTES)
    throw new Error('Invalid asset pack index size.')
  const bytes = new Uint8Array(ASSET_PACK_HEADER_SIZE)
  bytes.set(new TextEncoder().encode(ASSET_PACK_MAGIC))
  const view = new DataView(bytes.buffer)
  view.setUint32(8, ASSET_PACK_VERSION, true)
  view.setUint32(12, indexLength, true)
  return bytes
}

export function decodeAssetPackHeader(bytes: Uint8Array, fileSize: number): number {
  if (
    bytes.length !== ASSET_PACK_HEADER_SIZE ||
    new TextDecoder().decode(bytes.subarray(0, 8)) !== ASSET_PACK_MAGIC
  )
    throw new Error('Invalid AirDojo asset pack magic.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(8, true) !== ASSET_PACK_VERSION)
    throw new Error('Unsupported AirDojo asset pack version.')
  const length = view.getUint32(12, true)
  if (!length || length > MAX_ASSET_INDEX_BYTES || ASSET_PACK_HEADER_SIZE + length > fileSize)
    throw new Error('Invalid AirDojo asset pack index size.')
  return length
}

export function decodeAssetPackIndex(bytes: Uint8Array, fileSize: number): AssetPackIndex {
  const payloadOffset = ASSET_PACK_HEADER_SIZE + bytes.byteLength
  if (bytes.byteLength > MAX_ASSET_INDEX_BYTES || payloadOffset > fileSize)
    throw new Error('Invalid asset pack index bounds.')
  const raw: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  if (!Array.isArray(raw) || !raw.length) throw new Error('Empty asset pack index.')
  let offset = 0
  let previousPath = ''
  const paths = new Set<string>()
  const entries = raw.map((value: unknown): AssetPackEntry => {
    if (!value || typeof value !== 'object') throw new Error('Invalid asset pack entry.')
    const entry = value as Partial<AssetPackEntry>
    const { path, mimeType, length, sha256 } = entry
    if (
      typeof path !== 'string' ||
      path <= previousPath ||
      paths.has(path.toLowerCase()) ||
      typeof mimeType !== 'string' ||
      assetMimeType(path) !== mimeType ||
      entry.offset !== offset ||
      typeof length !== 'number' ||
      !Number.isSafeInteger(length) ||
      length <= 0 ||
      length > fileSize - payloadOffset - offset ||
      typeof sha256 !== 'string' ||
      !ASSET_SHA256.test(sha256)
    )
      throw new Error(`Invalid asset pack entry: ${String(path)}`)
    const result = { path, mimeType, offset, length, sha256 }
    paths.add(path.toLowerCase())
    previousPath = path
    offset += length
    return result
  })
  if (payloadOffset + offset !== fileSize) throw new Error('Invalid asset pack payload size.')
  return { payloadOffset, entries }
}
