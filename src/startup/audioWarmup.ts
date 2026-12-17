import { sharedAudioBufferCache } from '@/audio/AudioBufferCache'
import { gameplayAudioUrls } from '@/audio/gameplayAudioAssets'

export interface AudioWarmupProgress {
  completed: number
  total: number
  failed: number
}

/** Limit concurrent decoding; failed assets remain eligible for the normal lazy-load retry. */
export async function warmAudioBuffers(
  urls: readonly string[],
  load: (url: string) => Promise<unknown>,
  onProgress: (progress: AudioWarmupProgress) => void,
  signal?: AbortSignal,
): Promise<AudioWarmupProgress> {
  const uniqueUrls = [...new Set(urls)]
  const progress = { completed: 0, total: uniqueUrls.length, failed: 0 }
  let next = 0
  onProgress({ ...progress })

  async function worker() {
    while (!signal?.aborted && next < uniqueUrls.length) {
      const url = uniqueUrls[next++]!
      try {
        await load(url)
      } catch {
        progress.failed++
      }
      progress.completed++
      if (!signal?.aborted) onProgress({ ...progress })
    }
  }

  await Promise.all(Array.from({ length: Math.min(3, uniqueUrls.length) }, worker))
  return progress
}

export async function prepareGameplayAudio(
  onProgress: (progress: AudioWarmupProgress) => void,
  signal: AbortSignal,
): Promise<void> {
  // Decode without opening an audio output device or asking the browser for autoplay.
  // The live mixers reuse these AudioBuffers, even if the output sample rate differs.
  const context = new OfflineAudioContext(1, 1, 48_000)
  const result = await warmAudioBuffers(
    gameplayAudioUrls(),
    (url) => sharedAudioBufferCache.get(context, url, signal),
    onProgress,
    signal,
  )
  if (!signal.aborted) {
    console.info('[AirDojo] Audio warmup', {
      ...result,
      decodedMiB: sharedAudioBufferCache.decodedByteSize / 1024 ** 2,
    })
  }
}
