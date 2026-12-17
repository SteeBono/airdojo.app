// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { prepareGameplayAudio, warmAudioBuffers } from './audioWarmup'
import { gameplayAudioUrls } from '@/audio/gameplayAudioAssets'

const yieldTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

describe('gameplay audio warmup', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('prepares gameplay sounds without creating a live playback context', async () => {
    const decode = vi.fn(async () => ({ length: 1, numberOfChannels: 1 }) as AudioBuffer)
    const offline = vi.fn(function () {
      return { decodeAudioData: decode }
    })
    const live = vi.fn(function () {
      throw new Error('Live AudioContext must not be created during warmup')
    })
    vi.stubGlobal('OfflineAudioContext', offline)
    vi.stubGlobal('AudioContext', live)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new ArrayBuffer(8))),
    )

    const progress = vi.fn()
    await prepareGameplayAudio(progress, new AbortController().signal)

    const total = gameplayAudioUrls().length
    expect(offline).toHaveBeenCalledWith(1, 1, 48_000)
    expect(live).not.toHaveBeenCalled()
    expect(decode).toHaveBeenCalledTimes(total)
    expect(progress).toHaveBeenLastCalledWith({ completed: total, total, failed: 0 })
  })

  it('includes all current gameplay sound categories without decoding the music playlist', () => {
    const urls = gameplayAudioUrls()
    expect(urls).toContain('/audio/engines/sedan-4-cylinder/loops/idle.wav')
    expect(urls).toContain('/audio/engines/sedan-4-cylinder/loops/6460rpm-off-load.wav')
    expect(urls).toContain('/audio/engines/sedan-4-cylinder/one-shots/neutral-rev.wav')
    expect(urls).toContain('/audio/boosts/standard/boost-loop.wav')
    expect(urls).toContain('/audio/movement/dodge.wav')
    expect(urls).toContain('/audio/impacts/car-ball.wav')
    expect(urls).toContain('/audio/environment/wind-loop.wav')
    expect(urls.every((url) => !url.includes('/music/'))).toBe(true)
    expect(new Set(urls).size).toBe(urls.length)
  })

  it('deduplicates, bounds concurrent work and tolerates a failed sample', async () => {
    let active = 0
    let peak = 0
    const load = vi.fn(async (url: string) => {
      active++
      peak = Math.max(peak, active)
      await yieldTask()
      active--
      if (url === 'bad') throw new Error('decode error')
    })
    const onProgress = vi.fn()
    const result = await warmAudioBuffers(['a', 'b', 'a', 'bad', 'c', 'd'], load, onProgress)
    expect(result).toEqual({ completed: 5, total: 5, failed: 1 })
    expect(load).toHaveBeenCalledTimes(5)
    expect(peak).toBe(3)
    expect(onProgress).toHaveBeenLastCalledWith(result)
  })

  it('does not queue additional assets or publish stale progress after abort', async () => {
    const abort = new AbortController()
    const load = vi.fn(async () => {
      abort.abort()
    })
    const onProgress = vi.fn()
    await warmAudioBuffers(['a', 'b', 'c', 'd'], load, onProgress, abort.signal)
    expect(load).toHaveBeenCalledTimes(1)
    expect(onProgress).toHaveBeenCalledTimes(1)
  })
})
