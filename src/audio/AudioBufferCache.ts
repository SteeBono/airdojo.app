import { resolveAssetUrl } from '@/assets/assetResolver'
// Share decoded buffers across vehicles; playback nodes and volume remain instance-local.

const DEFAULT_MAX_DECODED_BYTES = 64 * 1024 * 1024 // 64 MB of decoded PCM across all cached assets.

/** A decoder can be a live AudioContext or an OfflineAudioContext. */
export type AudioDecoder = Pick<BaseAudioContext, 'decodeAudioData'>

interface CacheEntry {
  buffer: AudioBuffer
  byteSize: number
  lastAccess: number
}

/** Decoded PCM size, not the compressed file size on disk — Web Audio stores one 32-bit float per
 *  sample per channel, regardless of the source file's own bit depth/compression. */
function estimateDecodedBytes(buffer: AudioBuffer): number {
  return buffer.length * buffer.numberOfChannels * 4
}

export class AudioBufferCache {
  private readonly entries = new Map<string, CacheEntry>()
  private readonly pending = new Map<string, Promise<AudioBuffer>>()
  private readonly maxBytes: number
  private totalBytes = 0
  private clock = 0

  constructor(maxBytes: number = DEFAULT_MAX_DECODED_BYTES) {
    this.maxBytes = maxBytes
  }

  get entryCount(): number {
    return this.entries.size
  }

  get decodedByteSize(): number {
    return this.totalBytes
  }

  has(url: string): boolean {
    return this.entries.has(url)
  }

  /**
   * Resolves to the decoded `AudioBuffer` for `url`, loading it lazily on first request. Concurrent
   * `get()` calls for the same URL (e.g. two vehicles mounting in the same frame) share a single
   * in-flight fetch+decode rather than duplicating the work. A failed load is never cached — the next
   * `get()` call for the same URL retries from scratch.
   *
   * `signal`, if given, governs only what THIS CALLER observes: aborting it rejects this caller's
   * promise early without cancelling the underlying shared fetch, so one caller's unmount/abort can
   * never starve a different, still-active caller sharing the same in-flight request.
   */
  get(ctx: AudioDecoder, url: string, signal?: AbortSignal): Promise<AudioBuffer> {
    const cached = this.entries.get(url)
    if (cached) {
      cached.lastAccess = ++this.clock
      return Promise.resolve(cached.buffer)
    }

    let inFlight = this.pending.get(url)
    if (!inFlight) {
      inFlight = this.fetchAndDecode(ctx, url)
      this.pending.set(url, inFlight)
      inFlight.then(
        (buffer) => {
          this.pending.delete(url)
          this.store(url, buffer)
        },
        () => {
          this.pending.delete(url)
        },
      )
    }

    if (!signal) return inFlight

    return new Promise<AudioBuffer>((resolve, reject) => {
      const abortError = () => signal.reason ?? new DOMException('Aborted', 'AbortError')
      if (signal.aborted) {
        reject(abortError())
        return
      }
      const onAbort = () => reject(abortError())
      signal.addEventListener('abort', onAbort, { once: true })
      inFlight!.then(
        (buffer) => {
          signal.removeEventListener('abort', onAbort)
          resolve(buffer)
        },
        (error: unknown) => {
          signal.removeEventListener('abort', onAbort)
          reject(error)
        },
      )
    })
  }

  private async fetchAndDecode(ctx: AudioDecoder, url: string): Promise<AudioBuffer> {
    const response = await fetch(resolveAssetUrl(url))
    if (!response.ok) {
      throw new Error(`AudioBufferCache: HTTP ${response.status} for ${url}`)
    }
    // A misconfigured server/dev-proxy 404 sometimes resolves as a 200 HTML fallback page rather than
    // a real HTTP error — decodeAudioData's own rejection on that input is far less diagnosable than
    // catching it here (originally EngineMixer-only; generalized here since every mixer can hit it).
    const contentType = response.headers.get('content-type') ?? ''
    if (contentType.includes('text/html')) {
      throw new Error(`AudioBufferCache: received HTML instead of audio for ${url}`)
    }
    const arrayBuffer = await response.arrayBuffer()
    if (arrayBuffer.byteLength === 0) {
      throw new Error(`AudioBufferCache: empty audio file for ${url}`)
    }
    return ctx.decodeAudioData(arrayBuffer)
  }

  private store(url: string, buffer: AudioBuffer): void {
    const byteSize = estimateDecodedBytes(buffer)
    this.entries.set(url, { buffer, byteSize, lastAccess: ++this.clock })
    this.totalBytes += byteSize
    this.evict()
  }

  /** Evicts least-recently-used entries until under budget — but never below one entry, so a single
   *  asset larger than `maxBytes` alone doesn't get evicted the instant it's stored (which would defeat
   *  caching it at all) and reloaded forever. */
  private evict(): void {
    while (this.totalBytes > this.maxBytes && this.entries.size > 1) {
      let oldestUrl: string | null = null
      let oldestAccess = Infinity
      for (const [url, entry] of this.entries) {
        if (entry.lastAccess < oldestAccess) {
          oldestAccess = entry.lastAccess
          oldestUrl = url
        }
      }
      if (oldestUrl === null) break
      const evicted = this.entries.get(oldestUrl)!
      this.entries.delete(oldestUrl)
      this.totalBytes -= evicted.byteSize
    }
  }
}

/** The one shared cache instance every mixer should use — reuses whatever decoder the caller
 *  passes to `get()` (see `VehicleAudioContext.ts`'s own shared singleton), never creates or closes a
 *  context itself. */
export const sharedAudioBufferCache = new AudioBufferCache()
