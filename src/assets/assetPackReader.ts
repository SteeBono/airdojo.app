import {
  ASSET_PACK_HEADER_SIZE,
  decodeAssetPackHeader,
  decodeAssetPackIndex,
  type AssetPackEntry,
  type AssetPackIndex,
} from './assetPackFormat.ts'

/** Keeps a single Blob, with stable object URLs for loader caches for the document's lifetime. */
export class AssetPackReader {
  private readonly entries: Map<string, AssetPackEntry>
  private readonly payloadOffset: number
  private blob: Blob | undefined
  private readonly urls = new Map<string, string>()
  private disposed = false

  private constructor(blob: Blob, index: AssetPackIndex) {
    this.blob = blob
    this.payloadOffset = index.payloadOffset
    this.entries = new Map(index.entries.map((entry) => [entry.path, entry]))
  }

  static async open(blob: Blob): Promise<AssetPackReader> {
    const header = new Uint8Array(await blob.slice(0, ASSET_PACK_HEADER_SIZE).arrayBuffer())
    const length = decodeAssetPackHeader(header, blob.size)
    const index = new Uint8Array(
      await blob.slice(ASSET_PACK_HEADER_SIZE, ASSET_PACK_HEADER_SIZE + length).arrayBuffer(),
    )
    return new AssetPackReader(blob, decodeAssetPackIndex(index, blob.size))
  }

  has(path: string): boolean {
    return !this.disposed && this.entries.has(path)
  }

  slice(path: string): Blob {
    if (this.disposed || !this.blob) throw new Error('Asset pack has been disposed.')
    const entry = this.entries.get(path)
    if (!entry) throw new Error(`Missing packed asset: ${path}`)
    const start = this.payloadOffset + entry.offset
    return this.blob.slice(start, start + entry.length, entry.mimeType)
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
    this.blob = undefined
  }
}
