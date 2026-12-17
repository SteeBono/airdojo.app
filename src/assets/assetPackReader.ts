import {
  ASSET_PACK_HEADER_SIZE,
  decodeAssetPackHeader,
  decodeAssetPackIndex,
  type AssetPackEntry,
} from './assetPackFormat.ts'

interface PackedAsset {
  blob: Blob
  payloadOffset: number
  entry: AssetPackEntry
}

/** Keeps one Blob per pack and stable object URLs for the document's lifetime. */
export class AssetPackReader {
  private readonly entries = new Map<string, PackedAsset>()
  private readonly urls = new Map<string, string>()
  private disposed = false

  private constructor() {}

  static open(blob: Blob): Promise<AssetPackReader> {
    return AssetPackReader.openMany([blob])
  }

  static async openMany(blobs: readonly Blob[]): Promise<AssetPackReader> {
    if (!blobs.length) throw new Error('Missing asset packs.')
    const reader = new AssetPackReader()
    const paths = new Set<string>()
    for (const blob of blobs) {
      const header = new Uint8Array(await blob.slice(0, ASSET_PACK_HEADER_SIZE).arrayBuffer())
      const length = decodeAssetPackHeader(header, blob.size)
      const index = new Uint8Array(
        await blob.slice(ASSET_PACK_HEADER_SIZE, ASSET_PACK_HEADER_SIZE + length).arrayBuffer(),
      )
      const { payloadOffset, entries } = decodeAssetPackIndex(index, blob.size)
      for (const entry of entries) {
        const key = entry.path.toLowerCase()
        if (paths.has(key)) throw new Error(`Duplicate packed asset: ${entry.path}`)
        paths.add(key)
        reader.entries.set(entry.path, { blob, payloadOffset, entry })
      }
    }
    return reader
  }

  has(path: string): boolean {
    return !this.disposed && this.entries.has(path)
  }

  slice(path: string): Blob {
    if (this.disposed) throw new Error('Asset pack has been disposed.')
    const packed = this.entries.get(path)
    if (!packed) throw new Error(`Missing packed asset: ${path}`)
    const { blob, payloadOffset, entry } = packed
    const start = payloadOffset + entry.offset
    return blob.slice(start, start + entry.length, entry.mimeType)
  }

  url(path: string): string {
    if (this.disposed) throw new Error('Asset pack has been disposed.')
    let url = this.urls.get(path)
    if (!url) {
      url = URL.createObjectURL(this.slice(path))
      this.urls.set(path, url)
    }
    // Drei's environment loader selects the loader using the filename extension.
    // The fragment is not part of the underlying Blob resource.
    return `${url}#.${path.split('.').pop()}`
  }

  /** Only dispose when no consumers remain. Browser unload releases URLs automatically. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const url of this.urls.values()) URL.revokeObjectURL(url)
    this.urls.clear()
    this.entries.clear()
  }
}
