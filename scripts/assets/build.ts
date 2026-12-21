import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
  lstatSync,
} from 'node:fs'
import { join } from 'node:path'
import {
  ASSET_PACK_HEADER_SIZE,
  ASSET_PACK_PATH,
  MAX_ASSET_PACK_BYTES,
  MAX_ASSET_INDEX_BYTES,
  assetMimeType,
  decodeAssetPackIndex,
  encodeAssetPackHeader,
  type AssetPackEntry,
} from '../../src/assets/assetPackFormat.ts'
import {
  REQUIRED_ASSETS,
  OPTIONAL_AUDIO_ASSETS,
  isCatalogAsset,
} from '../../src/assets/runtimeAssetCatalog.ts'

export { REQUIRED_ASSETS }

export const ASSET_DIRECTORIES = ['models', 'audio', 'environment'] as const
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

function walk(root: string, prefix: string): string[] {
  const directory = join(root, prefix)
  if (!existsSync(directory)) return []
  if (!lstatSync(directory).isDirectory()) throw new Error(`Invalid asset directory: ${directory}`)
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = `${prefix}/${entry.name}`
    if (entry.isSymbolicLink()) throw new Error(`Asset symlinks are not supported: ${path}`)
    return entry.isDirectory() ? walk(root, path) : entry.isFile() ? [path] : []
  })
}

export function assertMigratedAssets(directory: string): void {
  for (const name of ASSET_DIRECTORIES) {
    if (existsSync(join(directory, name)))
      throw new Error(
        `Unexpected individual assets in ${directory}/${name}. Run npm run assets:migrate for public assets, or clean the stale build output.`,
      )
  }
}

/** Inventory without deleting source files or changing the pack. */
export function auditAssetSource(source: string) {
  const files = ASSET_DIRECTORIES.flatMap((name) => walk(source, name)).sort()
  const eligible = files.filter((path) => assetMimeType(`/${path}`))
  const seen = new Set<string>()
  for (const path of eligible) {
    const key = path.toLowerCase()
    if (seen.has(key)) throw new Error(`Invalid asset pack entry: case collision ${path}`)
    seen.add(key)
  }
  const included = eligible.filter((path) => isCatalogAsset(`/${path}`))
  const unconfigured = eligible.filter((path) => !isCatalogAsset(`/${path}`))
  const authoring = files.filter((path) => !assetMimeType(`/${path}`))
  const available = new Set(included)
  const missingRequired = REQUIRED_ASSETS.filter((path) => !available.has(path))
  const missingOptional = OPTIONAL_AUDIO_ASSETS.filter((path) => !available.has(path))
  return { included, unconfigured, authoring, missingRequired, missingOptional }
}

/** Blob URLs cannot resolve relative external GLTF resources. Reject them at build time. */
export function assertSelfContainedGlb(bytes: Buffer, path: string): void {
  if (
    bytes.length < 20 ||
    bytes.toString('ascii', 0, 4) !== 'glTF' ||
    bytes.readUInt32LE(4) !== 2 ||
    bytes.readUInt32LE(8) !== bytes.length ||
    bytes.readUInt32LE(16) !== 0x4e4f534a ||
    bytes.readUInt32LE(12) > bytes.length - 20
  )
    throw new Error(`Invalid GLB: ${path}`)
  const document = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as {
    buffers?: { uri?: string }[]
    images?: { uri?: string }[]
  }
  if (
    [...(document.buffers ?? []), ...(document.images ?? [])].some(
      ({ uri }) => uri && !uri.startsWith('data:'),
    )
  )
    throw new Error(`GLB must embed all buffers and images: ${path}`)
}

export function writeAssetPack(
  source: string,
  output: string,
  maxBytes = MAX_ASSET_PACK_BYTES,
  logger: Pick<Console, 'info' | 'warn' | 'log'> = console,
) {
  if (
    !Number.isSafeInteger(maxBytes) ||
    maxBytes <= ASSET_PACK_HEADER_SIZE ||
    maxBytes > MAX_ASSET_PACK_BYTES
  )
    throw new Error('Invalid asset pack size limit.')
  const {
    included: paths,
    missingRequired,
    missingOptional,
    unconfigured,
  } = auditAssetSource(source)
  if (missingRequired.length) {
    throw new Error(`Asset pack: missing assets-src/${missingRequired.join(', assets-src/')}`)
  }
  for (const path of unconfigured) logger.info(`[AirDojo] Excluded unconfigured asset: ${path}`)
  for (const path of missingOptional) logger.warn(`[AirDojo] Optional audio unavailable: ${path}`)
  const packs: { filename: string; sha256: string; bytes: number; entries: AssetPackEntry[] }[] = []
  const payloads: { filename: string; pack: Buffer }[] = []
  let offset = 0
  let indexBytes = 2 // JSON array brackets
  let entries: AssetPackEntry[] = []
  let data: Buffer[] = []
  function flush() {
    if (!entries.length) return
    const index = Buffer.from(JSON.stringify(entries), 'utf8')
    const header = encodeAssetPackHeader(index.length)
    decodeAssetPackIndex(index, ASSET_PACK_HEADER_SIZE + index.length + offset)
    const pack = Buffer.concat([header, index, ...data])
    if (pack.length > maxBytes) throw new Error('Asset pack exceeds size limit.')
    const sha256 = hash(pack)
    const filename = `airdojo.${sha256.slice(0, 20)}.data`
    packs.push({ filename, sha256, bytes: pack.length, entries })
    payloads.push({ filename, pack })
    entries = []
    data = []
    offset = 0
    indexBytes = 2
  }
  for (const path of paths) {
    const bytes = readFileSync(join(source, path))
    const mimeType = assetMimeType(`/${path}`)
    if (!mimeType || !bytes.length) throw new Error(`Invalid or empty asset: ${path}`)
    if (/\.glb$/i.test(path)) assertSelfContainedGlb(bytes, path)
    const entry = { path: `/${path}`, offset, length: bytes.length, mimeType, sha256: hash(bytes) }
    let added = Buffer.byteLength(JSON.stringify(entry)) + (entries.length ? 1 : 0)
    if (
      entries.length &&
      (ASSET_PACK_HEADER_SIZE + indexBytes + added + offset + bytes.length > maxBytes ||
        indexBytes + added > MAX_ASSET_INDEX_BYTES)
    ) {
      flush()
      entry.offset = 0
      added = Buffer.byteLength(JSON.stringify(entry))
    }
    if (
      ASSET_PACK_HEADER_SIZE + indexBytes + added + bytes.length + offset > maxBytes ||
      indexBytes + added > MAX_ASSET_INDEX_BYTES
    )
      throw new Error(`Asset cannot fit in a single pack (${maxBytes} bytes): ${path}`)
    entries.push(entry)
    data.push(bytes)
    offset += bytes.length
    indexBytes += added
  }
  flush()
  mkdirSync(output, { recursive: true })
  const filenames = new Set(packs.map((pack) => pack.filename))
  for (const { filename, pack } of payloads) writeFileSync(join(output, filename), pack)
  for (const old of readdirSync(output)) {
    if (ASSET_PACK_PATH.test(`/${old}`) && !filenames.has(old)) rmSync(join(output, old))
  }
  for (const pack of packs) {
    logger.log(
      `[AirDojo] Asset pack ${pack.filename}: ${pack.entries.length} files, ${(pack.bytes / 1024 ** 2).toFixed(2)} MiB`,
    )
  }
  logger.log(
    `[AirDojo] ${packs.length} asset packs: ${paths.length} files, ${(packs.reduce((total, pack) => total + pack.bytes, 0) / 1024 ** 2).toFixed(2)} MiB total`,
  )
  return packs
}
