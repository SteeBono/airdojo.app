import { sharedAudioBufferCache } from './AudioBufferCache'
import { MovementEvents, type MovementEvent, type MovementTelemetry } from './MovementEvents'

export const MOVEMENT_SETTINGS = {
  basePath: '/audio/movement',
  volume: 0.75,
  sounds: {
    jump: {
      files: ['jump-1.wav', 'jump-2.wav', 'jump-3.wav'],
      volume: 0.8,
    },
    doubleJump: {
      files: ['double-jump-1.wav', 'double-jump-2.wav', 'double-jump-3.wav'],
      volume: 0.9,
    },

    dodge: {
      files: ['dodge.wav'],
      volume: 1,
    },
  },
} as const

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0)

export class MovementMixer {
  private readonly ctx: AudioContext
  private readonly master: GainNode
  private readonly events = new MovementEvents()
  private readonly buffers = new Map<MovementEvent, AudioBuffer[]>()
  private readonly lastBuffer = new Map<MovementEvent, AudioBuffer>()
  private readonly voices = new Map<AudioBufferSourceNode, GainNode>()
  private paused = false
  private disposed = false
  private level = 1

  constructor(ctx: AudioContext, output: AudioNode) {
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = MOVEMENT_SETTINGS.volume
    this.master.connect(output)
  }

  async load(signal: AbortSignal): Promise<void> {
    await Promise.all(
      (Object.keys(MOVEMENT_SETTINGS.sounds) as MovementEvent[]).map(async (key) => {
        const samples = await Promise.all(
          MOVEMENT_SETTINGS.sounds[key].files.map(async (file) => {
            const path = `${MOVEMENT_SETTINGS.basePath}/${file}`
            try {
              return await sharedAudioBufferCache.get(this.ctx, path, signal)
            } catch (error) {
              if (!signal.aborted && !this.disposed)
                console.warn('[MovementAudio] Sample unavailable:', path, error)
              return null
            }
          }),
        )
        if (!signal.aborted && !this.disposed) {
          this.buffers.set(
            key,
            samples.filter((sample): sample is AudioBuffer => sample !== null),
          )
        }
      }),
    )
  }

  update(input: MovementTelemetry): void {
    if (this.disposed || this.paused) return
    const event = this.events.update(input)
    if (event) this.play(event)
  }

  private play(event: MovementEvent): void {
    const buffers = this.buffers.get(event)
    if (!buffers?.length) return
    const last = this.lastBuffer.get(event)
    const candidates = buffers.length > 1 ? buffers.filter((buffer) => buffer !== last) : buffers
    const buffer = candidates[Math.floor(Math.random() * candidates.length)] ?? buffers[0]
    this.lastBuffer.set(event, buffer!)
    const source = this.ctx.createBufferSource()
    const gain = this.ctx.createGain()
    source.buffer = buffer!
    gain.gain.value = MOVEMENT_SETTINGS.sounds[event].volume
    source.connect(gain)
    gain.connect(this.master)
    this.voices.set(source, gain)
    source.onended = () => {
      this.voices.delete(source)
      source.disconnect()
      gain.disconnect()
    }
    source.start()
  }

  setVolume(v: number): void {
    this.level = clamp01(v)
    if (!this.disposed)
      this.master.gain.setTargetAtTime(
        this.paused ? 0 : this.level * MOVEMENT_SETTINGS.volume,
        this.ctx.currentTime,
        0.015,
      )
  }

  setPaused(paused: boolean): void {
    if (this.disposed || paused === this.paused) return
    this.paused = paused
    this.reset()
    this.setVolume(this.level)
  }

  reset(): void {
    this.events.reset()
    for (const [source, gain] of this.voices) {
      source.onended = null
      source.stop()
      source.disconnect()
      gain.disconnect()
    }
    this.voices.clear()
  }

  dispose(): void {
    if (this.disposed) return
    this.reset()
    this.disposed = true
    this.buffers.clear()
    this.lastBuffer.clear()
    this.master.disconnect()
  }
}
