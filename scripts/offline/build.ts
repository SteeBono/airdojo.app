import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ASSET_PACK_PATH, MAX_ASSET_PACK_BYTES } from '../../src/assets/assetPackFormat.ts'

const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex')

function walk(directory: string, prefix = ''): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relative = `${prefix}${entry.name}`
    return entry.isDirectory() ? walk(join(directory, entry.name), `${relative}/`) : [relative]
  })
}

function isRuntimeAsset(path: string): boolean {
  if (path === 'index.html' || path === 'favicon.svg' || path === 'manifest.webmanifest')
    return true
  if (path.startsWith('icons/')) return /\.(png|svg)$/i.test(path)
  if (path.startsWith('assets/')) return !path.endsWith('.map')
  return ASSET_PACK_PATH.test(`/${path}`)
}

/** Run after Vite has written its bundle AND the existing RocketSim copy hook. */
export function writeOfflineBuild(directory: string): void {
  const required = ['index.html', 'assets/wasm/rocketSim.mjs', 'assets/wasm/rocketSim.wasm']
  for (const path of required) {
    if (!existsSync(join(directory, path)))
      throw new Error(`AirDojo offline build: missing ${path}. See scripts/offline/README.md.`)
  }
  const files = walk(directory)
    .filter(isRuntimeAsset)
    .sort()
    .map((path) => {
      const bytes = readFileSync(join(directory, path))
      return { url: `/${path}`, bytes: bytes.length, sha256: hash(bytes) }
    })
  const packs = files.filter((file) => ASSET_PACK_PATH.test(file.url))
  if (
    !packs.length ||
    packs.some(
      (pack) =>
        pack.url !== `/airdojo.${pack.sha256.slice(0, 20)}.data` ||
        pack.bytes <= 0 ||
        pack.bytes > MAX_ASSET_PACK_BYTES,
    )
  )
    throw new Error('AirDojo offline build: missing or invalid content-addressed asset packs.')
  const template = readFileSync(new URL('./worker.js', import.meta.url), 'utf8')
  const version = hash(JSON.stringify({ files, worker: hash(template) })).slice(0, 20)
  const manifest = { version, files }
  writeFileSync(join(directory, 'airdojo-assets.json'), JSON.stringify(manifest))
  writeFileSync(
    join(directory, 'airdojo-sw.js'),
    `const manifest = ${JSON.stringify(manifest)};\n${template}`,
  )
  console.log(
    `[AirDojo] Offline pack ${version}: ${files.length} files, ${(files.reduce((total, file) => total + file.bytes, 0) / 1_000_000).toFixed(1)} MB`,
  )
}
