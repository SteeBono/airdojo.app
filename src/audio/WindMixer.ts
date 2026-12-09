import { sharedAudioBufferCache } from './AudioBufferCache'
import type { EngineInput } from './VirtualTransmission'

export const WIND_SETTINGS = {
  path: '/audio/environment/wind_loop.wav',
  volume: 0.8,
  minSpeedKmh: 2,
  maxSpeedKmh: 65,
  minPlaybackRate: 0.8,
  maxPlaybackRate: 1.3,
  boostVolumeMultiplier: 0.35,
  fadeInMs: 200,
  fadeOutMs: 150,
} as const

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0)

export class WindMixer {
  private readonly ctx: AudioContext
  private readonly gain: GainNode
  private source?: AudioBufferSourceNode
  private paused = false
  private disposed = false
  private level = 1
  private intensity = 0
  private target = 0

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx
    this.gain = ctx.createGain()
    this.gain.gain.value = 0
    this.gain.connect(destination)
  }

  async load(signal: AbortSignal): Promise<void> {
    const buffer = await sharedAudioBufferCache.get(this.ctx, WIND_SETTINGS.path, signal)
    if (signal.aborted || this.disposed || this.source) return
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.playbackRate.value = WIND_SETTINGS.minPlaybackRate
    source.connect(this.gain)
    source.start()
    this.source = source
  }

  update(input: EngineInput): void {
    if (this.disposed || this.paused || !this.source) return
    const s = WIND_SETTINGS
    const speed = Number.isFinite(input.speedKmh) ? Math.abs(input.speedKmh) : 0
    const progress = clamp01((speed - s.minSpeedKmh) / (s.maxSpeedKmh - s.minSpeedKmh))
    this.intensity = input.isOnGround
      ? 0
      : Math.pow(progress, 0.8) * (input.isBoosting ? s.boostVolumeMultiplier : 1)
    this.applyVolume()
    const rate = s.minPlaybackRate + (s.maxPlaybackRate - s.minPlaybackRate) * progress
    this.source.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.08)
  }

  private applyVolume(): void {
    if (this.disposed) return
    const next = this.paused ? 0 : this.intensity * this.level * WIND_SETTINGS.volume
    if (Math.abs(next - this.target) < 0.0001 && next !== 0) return
    if (next === this.target) return
    const tau = (next > this.target ? WIND_SETTINGS.fadeInMs : WIND_SETTINGS.fadeOutMs) / 3000
    this.target = next
    this.gain.gain.setTargetAtTime(next, this.ctx.currentTime, tau)
  }

  setVolume(v: number): void {
    this.level = clamp01(v)
    this.applyVolume()
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return
    this.paused = paused
    this.reset()
  }

  reset(): void {
    if (this.disposed) return
    this.intensity = 0
    this.target = 0
    const now = this.ctx.currentTime
    this.gain.gain.cancelScheduledValues(now)
    this.gain.gain.setValueAtTime(0, now)
    if (this.source) {
      this.source.playbackRate.cancelScheduledValues(now)
      this.source.playbackRate.setValueAtTime(WIND_SETTINGS.minPlaybackRate, now)
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    if (this.source) {
      this.source.stop()
      this.source.disconnect()
      this.source = undefined
    }
    this.gain.disconnect()
  }
}
