import { isAssetNamespace } from './assetPackFormat'
import type { AssetPackReader } from './assetPackReader'
import { loadAssetPack } from './assetPackLoader'

let reader: AssetPackReader | undefined
let pending: Promise<void> | undefined

/** After offline installation, read the cached Blob; development needs no pack or worker. */
export function prepareRuntimeAssets(verify = false): Promise<void> {
  if (!import.meta.env.PROD || reader) return Promise.resolve()
  pending ??= loadAssetPack(verify)
    .then((pack) => {
      reader = pack
    })
    .finally(() => {
      pending = undefined
    })
  return pending
}

/** Logical paths remain stable. Only loader boundaries resolve to a production object URL. */
export function resolveAssetUrl(path: string): string {
  if (!import.meta.env.PROD || !isAssetNamespace(path)) return path
  if (!reader) throw new Error('AirDojo asset pack is not initialized.')
  return reader.url(path)
}

export function hasRuntimeAsset(path: string): boolean {
  return !import.meta.env.PROD || !isAssetNamespace(path) || reader?.has(path) === true
}
