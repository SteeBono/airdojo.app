import { sharedAudioBufferCache } from './AudioBufferCache'
import type { BoostAudioProfile } from './BoostAudioProfiles'

const FADE_IN_SECONDS = 0.035
const FADE_OUT_SECONDS = 0.08
const clampVolume = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

export class BoostMixer {
  private readonly ctx: AudioContext
  private readonly profile: BoostAudioProfile
  private readonly master: GainNode
  private readonly loopGain: GainNode
  private loop?: AudioBufferSourceNode
  private startBuffer?: AudioBuffer
  private endBuffer?: AudioBuffer
  private shots = new Set<AudioBufferSourceNode>()
  private active = false
  private paused = false
  private disposed = false
  private level = 1

  constructor(ctx: AudioContext, profile: BoostAudioProfile, output: AudioNode) {
    this.ctx = ctx
    this.profile = profile
    this.master = ctx.createGain()
    this.loopGain = ctx.createGain()
    this.master.gain.value = clampVolume(profile.volume)
    this.loopGain.gain.value = 0
    this.loopGain.connect(this.master)
    this.master.connect(output)
  }

  async load(signal?: AbortSignal): Promise<void> {
    const get = async (file: string): Promise<AudioBuffer> => {
      const path = `${this.profile.basePath}/${file}`
      return sharedAudioBufferCache.get(this.ctx, path, signal)
    }
    const optional = async (file?: string): Promise<AudioBuffer | undefined> => {
      if (!file) return undefined
      try {
        return await get(file)
      } catch (error) {
        if (signal?.aborted) throw error
        console.warn('[BoostAudio] Optional sample unavailable:', file, error)
        return undefined
      }
    }
    const [buffer, start, end] = await Promise.all([
      get(this.profile.loop),
      optional(this.profile.start),
      optional(this.profile.end),
    ])
    if (this.disposed || signal?.aborted) return
    this.startBuffer = start
    this.endBuffer = end
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.connect(this.loopGain)
    source.start()
    this.loop = source
  }

  private fade(param: AudioParam, target: number, seconds: number): void {
    const now = this.ctx.currentTime
    if (typeof param.cancelAndHoldAtTime === 'function') {
      param.cancelAndHoldAtTime(now)
      param.linearRampToValueAtTime(target, now + seconds)
    } else {
      param.cancelScheduledValues(now)
      param.setTargetAtTime(target, now, seconds / 4)
      param.setValueAtTime(target, now + seconds * 2)
    }
  }

  private stopShots(): void {
    for (const source of this.shots) {
      source.onended = null
      source.stop()
      source.disconnect()
    }
    this.shots.clear()
  }

  private play(buffer?: AudioBuffer): void {
    if (!buffer) return
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.connect(this.master)
    this.shots.add(source)
    source.onended = () => {
      this.shots.delete(source)
      source.disconnect()
    }
    source.start()
  }

  update(isBoosting: boolean): void {
    if (this.disposed || this.paused || !this.loop || this.active === isBoosting) return
    this.active = isBoosting
    this.stopShots()
    this.fade(
      this.loopGain.gain,
      isBoosting ? 1 : 0,
      isBoosting ? FADE_IN_SECONDS : FADE_OUT_SECONDS,
    )
    this.play(isBoosting ? this.startBuffer : this.endBuffer)
  }

  setVolume(volume: number): void {
    this.level = clampVolume(volume)
    if (!this.disposed)
      this.fade(
        this.master.gain,
        this.paused ? 0 : this.level * clampVolume(this.profile.volume),
        FADE_IN_SECONDS,
      )
  }

  setPaused(paused: boolean): void {
    if (this.disposed || this.paused === paused) return
    this.paused = paused
    if (paused) this.reset()
    this.setVolume(this.level)
  }

  reset(): void {
    if (this.disposed) return
    this.active = false
    this.stopShots()
    this.fade(this.loopGain.gain, 0, FADE_OUT_SECONDS)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.stopShots()
    this.loop?.stop()
    this.loop?.disconnect()
    this.loop = undefined
    this.loopGain.disconnect()
    this.master.disconnect()
  }
}
