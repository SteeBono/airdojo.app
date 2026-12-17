import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AudioBufferCache } from './AudioBufferCache'

function fakeAudioBuffer(byteLengthPerChannel = 1000, numberOfChannels = 2): AudioBuffer {
  return {
    length: byteLengthPerChannel,
    numberOfChannels,
    sampleRate: 44100,
    duration: 1,
  } as unknown as AudioBuffer
}

function fakeContext(
  decode: (buf: ArrayBuffer) => Promise<AudioBuffer> = async () => fakeAudioBuffer(),
) {
  return {
    decodeAudioData: vi.fn(decode),
  } as unknown as AudioContext
}

function okResponse(byteLength = 8): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: () => 'audio/wav' },
    arrayBuffer: async () => new ArrayBuffer(byteLength),
  } as unknown as Response
}

describe('AudioBufferCache', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn(async () => okResponse())
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('cache hit: a second get() for the same URL does not re-fetch or re-decode', async () => {
    const cache = new AudioBufferCache()
    const ctx = fakeContext()

    const first = await cache.get(ctx, '/audio/a.wav')
    const second = await cache.get(ctx, '/audio/a.wav')

    expect(first).toBe(second)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(1)
    expect(cache.entryCount).toBe(1)
  })

  it('shares a buffer decoded offline with a live playback context', async () => {
    const cache = new AudioBufferCache()
    const offline = { decodeAudioData: vi.fn(async () => fakeAudioBuffer()) }
    const live = fakeContext()

    const decoded = await cache.get(offline, '/audio/prepared.wav')
    expect(await cache.get(live, '/audio/prepared.wav')).toBe(decoded)
    expect(offline.decodeAudioData).toHaveBeenCalledTimes(1)
    expect(live.decodeAudioData).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('deduplicates concurrent requests for the same asset into a single fetch+decode', async () => {
    const cache = new AudioBufferCache()
    const ctx = fakeContext()

    const [a, b, c] = await Promise.all([
      cache.get(ctx, '/audio/shared.wav'),
      cache.get(ctx, '/audio/shared.wav'),
      cache.get(ctx, '/audio/shared.wav'),
    ])

    expect(a).toBe(b)
    expect(b).toBe(c)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not dedupe distinct URLs', async () => {
    const cache = new AudioBufferCache()
    const ctx = fakeContext()

    await Promise.all([cache.get(ctx, '/audio/one.wav'), cache.get(ctx, '/audio/two.wav')])

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(cache.entryCount).toBe(2)
  })

  it('evicts least-recently-used entries once the decoded byte budget is exceeded', async () => {
    // Each fake buffer decodes to 1000 * 2ch * 4 bytes = 8000 bytes; budget fits two, not three.
    const cache = new AudioBufferCache(16_000)
    const ctx = fakeContext()

    await cache.get(ctx, '/audio/a.wav')
    await cache.get(ctx, '/audio/b.wav')
    expect(cache.entryCount).toBe(2)

    // Touch 'a' so 'b' becomes the least-recently-used entry.
    await cache.get(ctx, '/audio/a.wav')
    await cache.get(ctx, '/audio/c.wav')

    expect(cache.entryCount).toBe(2)
    expect(cache.has('/audio/a.wav')).toBe(true)
    expect(cache.has('/audio/c.wav')).toBe(true)
    expect(cache.has('/audio/b.wav')).toBe(false)
  })

  it('accounts for decoded memory size, not compressed file size — a tiny fetch can still evict', async () => {
    // The fetched/compressed payload is 8 bytes, but the "decoded" buffer is accounted at 8000 bytes.
    const cache = new AudioBufferCache(10_000)
    const ctx = fakeContext()

    await cache.get(ctx, '/audio/a.wav')
    expect(cache.decodedByteSize).toBe(8000)

    await cache.get(ctx, '/audio/b.wav')
    // 16000 > 10000 budget, so eviction must have already happened.
    expect(cache.entryCount).toBe(1)
    expect(cache.decodedByteSize).toBeLessThanOrEqual(10_000)
  })

  it('never evicts down to zero entries, even for a single asset larger than the whole budget', async () => {
    const cache = new AudioBufferCache(100) // smaller than one 8000-byte buffer
    const ctx = fakeContext()

    await cache.get(ctx, '/audio/huge.wav')

    expect(cache.entryCount).toBe(1)
    expect(cache.has('/audio/huge.wav')).toBe(true)
  })

  it('does not cache a failed request, and a later get() retries from scratch', async () => {
    const cache = new AudioBufferCache()
    const ctx = fakeContext()
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 404,
      headers: { get: () => '' },
      arrayBuffer: async () => new ArrayBuffer(0),
    } as unknown as Response)

    await expect(cache.get(ctx, '/audio/missing.wav')).rejects.toThrow()
    expect(cache.entryCount).toBe(0)
    expect(cache.has('/audio/missing.wav')).toBe(false)

    // Retry: fetchMock now resolves successfully (default implementation).
    const buffer = await cache.get(ctx, '/audio/missing.wav')
    expect(buffer).toBeDefined()
    expect(cache.entryCount).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('rejects an HTML response (misconfigured server/dev-proxy fallback) instead of trying to decode it', async () => {
    const cache = new AudioBufferCache()
    const ctx = fakeContext()
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: { get: () => 'text/html' },
      arrayBuffer: async () => new ArrayBuffer(100),
    } as unknown as Response)

    await expect(cache.get(ctx, '/audio/not-really-audio.wav')).rejects.toThrow(/HTML/)
    expect(ctx.decodeAudioData).not.toHaveBeenCalled()
  })

  it('rejects an empty audio file', async () => {
    const cache = new AudioBufferCache()
    const ctx = fakeContext()
    fetchMock.mockResolvedValueOnce(okResponse(0))

    await expect(cache.get(ctx, '/audio/empty.wav')).rejects.toThrow(/empty/i)
  })

  it("one caller's aborted signal rejects only that caller, without cancelling the shared in-flight load for others", async () => {
    const cache = new AudioBufferCache()
    const ctx = fakeContext()
    const controllerA = new AbortController()

    const callerA = cache.get(ctx, '/audio/shared.wav', controllerA.signal)
    const callerB = cache.get(ctx, '/audio/shared.wav') // no signal — must not be affected by A's abort

    controllerA.abort()

    await expect(callerA).rejects.toThrow()
    const resultB = await callerB
    expect(resultB).toBeDefined()
    // The underlying fetch+decode still only ran once, and B still got the real result.
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(cache.entryCount).toBe(1)
  })

  it('an already-aborted signal rejects get() immediately', async () => {
    const cache = new AudioBufferCache()
    const ctx = fakeContext()
    const controller = new AbortController()
    controller.abort()

    await expect(cache.get(ctx, '/audio/a.wav', controller.signal)).rejects.toThrow()
  })

  it('async disposal safety: a late-resolving decode does not throw or corrupt cache state if the caller has moved on', async () => {
    const cache = new AudioBufferCache()
    let resolveDecode: ((buffer: AudioBuffer) => void) | undefined
    const ctx = fakeContext(
      () =>
        new Promise<AudioBuffer>((resolve) => {
          resolveDecode = resolve
        }),
    )

    const pending = cache.get(ctx, '/audio/slow.wav')
    // `fetchAndDecode()` awaits both `fetch(url)` and `response.arrayBuffer()` before it ever calls
    // `decodeAudioData()` (and thus assigns `resolveDecode`) — wait for that assignment to actually
    // happen instead of assuming it's synchronous with `cache.get()` itself.
    await vi.waitFor(() => {
      if (!resolveDecode) throw new Error('decodeAudioData has not been called yet')
    })
    // Simulate the consumer (e.g. a disposed audio manager) no longer caring about the result at all —
    // the cache itself has no consumer-lifecycle concept, so this must simply resolve harmlessly
    // whenever decode eventually finishes, with no unhandled rejection or thrown error.
    resolveDecode!(fakeAudioBuffer())

    const buffer = await pending
    expect(buffer).toBeDefined()
    expect(cache.entryCount).toBe(1)
  })

  it('never mutates the decoded buffer object it hands out', async () => {
    const cache = new AudioBufferCache()
    const ctx = fakeContext()
    const buffer = await cache.get(ctx, '/audio/a.wav')
    const snapshot = { ...buffer }
    await cache.get(ctx, '/audio/a.wav')
    expect(buffer).toEqual(snapshot)
  })
})
