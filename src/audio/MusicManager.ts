import { hasRuntimeAsset, resolveAssetUrl } from '@/assets/assetResolver'
import type { MusicTrack } from './MusicPlaylist'

export interface MusicOptions {
  volume: number
  enabled: boolean
  shuffle: boolean
}

/** A single streaming player for the entire app, independent of vehicle audio. */
export class MusicManager {
  private readonly audio: HTMLAudioElement
  private readonly tracks: readonly MusicTrack[]
  private options: MusicOptions = { volume: 0.25, enabled: true, shuffle: true }
  private index = -1
  private queue: number[] = []
  private failed = new Set<number>()
  private unlocked = false
  private disposed = false
  private hidden = false
  private playPending = false
  private generation = 0
  private announced = false
  private readonly onTrackStarted?: (track: MusicTrack) => void

  constructor(tracks: readonly MusicTrack[], onTrackStarted?: (track: MusicTrack) => void) {
    this.onTrackStarted = onTrackStarted
    this.tracks = tracks
    this.audio = new Audio()
    this.audio.preload = 'none'
    this.audio.addEventListener('playing', this.onPlaying)
    this.audio.addEventListener('ended', this.onEnded)
    this.audio.addEventListener('error', this.onError)
  }

  get currentTrack(): MusicTrack | undefined {
    return this.tracks[this.index]
  }

  configure(options: MusicOptions): void {
    if (this.disposed) return
    if (this.options.shuffle !== options.shuffle) this.queue = []
    this.options = {
      ...options,
      volume: Number.isFinite(options.volume) ? Math.max(0, Math.min(1, options.volume)) : 0,
    }
    this.audio.volume = this.options.volume
    if (!this.shouldPlay()) this.pausePlayback()
    else this.resume()
  }

  unlock(): void {
    if (this.disposed) return
    this.unlocked = true
    this.resume()
  }

  setHidden(hidden: boolean): void {
    if (this.disposed) return
    this.hidden = hidden
    if (hidden) this.pausePlayback()
    else this.resume()
  }

  private pausePlayback(): void {
    if (this.playPending) {
      this.generation++
      this.playPending = false
    }
    this.audio.pause()
  }

  private shouldPlay(): boolean {
    return (
      !this.disposed &&
      this.unlocked &&
      !this.hidden &&
      this.options.enabled &&
      this.options.volume > 0
    )
  }

  private refillQueue(): void {
    const count = this.tracks.length
    this.queue = Array.from({ length: count }, (_, i) => (this.index + 1 + i) % count).filter(
      (i) => !this.failed.has(i),
    )
    if (!this.options.shuffle) return
    for (let i = this.queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      const a = this.queue[i]!
      this.queue[i] = this.queue[j]!
      this.queue[j] = a
    }
    if (this.queue.length > 1 && this.queue[0] === this.index) {
      const first = this.queue.shift()!
      this.queue.push(first)
    }
  }

  private selectNext(): boolean {
    // Source distributions may omit licensed music. Skip missing tracks without network requests.
    while (true) {
      if (!this.queue.length) this.refillQueue()
      const index = this.queue.shift()
      if (index === undefined) return false
      const track = this.tracks[index]
      if (!track) return false
      if (!hasRuntimeAsset(track.src)) {
        this.failed.add(index)
        continue
      }
      this.generation++
      this.playPending = false
      this.index = index
      this.announced = false
      this.audio.src = resolveAssetUrl(track.src)
      return true
    }
  }

  private resume(): void {
    if (!this.shouldPlay() || this.playPending) return
    if (this.index < 0 && !this.selectNext()) return
    if (!this.audio.paused && !this.audio.ended) return
    if (this.audio.ended && !this.selectNext()) return
    const generation = this.generation
    this.playPending = true
    void this.audio
      .play()
      .catch((error: unknown) => {
        if (this.disposed || generation !== this.generation) return
        // Browser autoplay restrictions are retried on the next user gesture.
        if (error instanceof DOMException && error.name === 'NotAllowedError') return
        if (error instanceof DOMException && error.name === 'AbortError') return
        this.skipFailed(error)
      })
      .finally(() => {
        if (generation === this.generation) {
          this.playPending = false
          if (!this.shouldPlay()) this.audio.pause()
        }
      })
  }

  private onPlaying = (): void => {
    const track = this.currentTrack
    if (!this.shouldPlay() || this.announced || !track) return
    this.announced = true
    this.onTrackStarted?.(track)
  }

  private onEnded = (): void => {
    if (this.selectNext()) this.resume()
  }

  private onError = (): void => {
    if (this.index >= 0) this.skipFailed(this.audio.error)
  }

  private skipFailed(error: unknown): void {
    if (this.disposed || this.index < 0) return
    console.warn('[MusicAudio] Track unavailable:', this.currentTrack?.src, error)
    this.failed.add(this.index)
    this.queue = this.queue.filter((i) => !this.failed.has(i))
    this.audio.pause()
    if (this.selectNext()) this.resume()
    else {
      this.generation++
      this.playPending = false
      this.index = -1
      this.audio.removeAttribute('src')
      this.audio.load()
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.generation++
    this.audio.pause()
    this.audio.removeEventListener('playing', this.onPlaying)
    this.audio.removeEventListener('ended', this.onEnded)
    this.audio.removeEventListener('error', this.onError)
    this.audio.removeAttribute('src')
    this.audio.load()
  }
}
