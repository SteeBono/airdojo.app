import { sharedAudioBufferCache } from './AudioBufferCache'
import type { EngineAudioProfile } from './EngineAudioProfiles'
import type { EngineState } from './VirtualTransmission'

const MIN_PLAYBACK_RATE = 0.55
const MAX_PLAYBACK_RATE = 2

const MIX_SMOOTHING_SECONDS = 0.035
const VOLUME_SMOOTHING_SECONDS = 0.04
const INITIAL_START_DELAY_SECONDS = 0.03

const HALF_PI = Math.PI / 2

type SampleKind = 'idle' | 'on' | 'off'

export interface SampleWeight {
  rpm: number
  kind: SampleKind
  gain: number
  rate: number
}

interface Voice {
  source: AudioBufferSourceNode
  gain: GainNode
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/**
 * Calculates the gain and playback rate of each engine sample
 * based on the current RPM and engine load.
 *
 * Uses equal-power crossfading between RPM levels and between
 * on-load and off-load samples.
 */
export function mixWeights(profile: EngineAudioProfile, rpm: number, load: number): SampleWeight[] {
  const levels = [profile.idleRPM, ...profile.rpmSamples]

  const currentRPM = clamp(
    Number.isFinite(rpm) ? rpm : profile.idleRPM,
    profile.idleRPM,
    profile.maxRPM,
  )

  const currentLoad = clamp(Number.isFinite(load) ? load : 0, 0, 1)

  // Find the two RPM levels surrounding the current RPM.
  let upperIndex = levels.findIndex((level) => level >= currentRPM)

  if (upperIndex === -1) {
    upperIndex = levels.length - 1
  }

  const lowerIndex = Math.max(0, upperIndex - 1)

  const lowerRPM = levels[lowerIndex] ?? profile.idleRPM
  const upperRPM = levels[upperIndex] ?? lowerRPM

  const rpmRange = upperRPM - lowerRPM

  // Protect against duplicate RPM levels and division by zero.
  const blend = rpmRange > 0 ? clamp((currentRPM - lowerRPM) / rpmRange, 0, 1) : 0

  const onLoadWeight = Math.sin(currentLoad * HALF_PI)
  const offLoadWeight = Math.cos(currentLoad * HALF_PI)

  return levels.flatMap((baseRPM, index): SampleWeight[] => {
    let rpmWeight = 0

    if (lowerIndex === upperIndex) {
      rpmWeight = index === lowerIndex ? 1 : 0
    } else if (index === lowerIndex) {
      rpmWeight = Math.cos(blend * HALF_PI)
    } else if (index === upperIndex) {
      rpmWeight = Math.sin(blend * HALF_PI)
    }

    const playbackRate = clamp(currentRPM / baseRPM, MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE)

    // The idle sample does not distinguish engine load.
    if (index === 0) {
      return [
        {
          rpm: baseRPM,
          kind: 'idle',
          gain: rpmWeight,
          rate: playbackRate,
        },
      ]
    }

    // Every other RPM level has an on-load and off-load sample.
    return [
      {
        rpm: baseRPM,
        kind: 'on',
        gain: rpmWeight * onLoadWeight,
        rate: playbackRate,
      },
      {
        rpm: baseRPM,
        kind: 'off',
        gain: rpmWeight * offLoadWeight,
        rate: playbackRate,
      },
    ]
  })
}

export class EngineMixer {
  private readonly ctx: AudioContext
  private readonly profile: EngineAudioProfile
  private readonly master: GainNode

  private voices: Voice[] = []

  private readonly shots = new Map<string, AudioBuffer>()

  private readonly activeShots = new Set<Voice>()

  private disposed = false

  constructor(ctx: AudioContext, profile: EngineAudioProfile, output: AudioNode) {
    this.ctx = ctx
    this.profile = profile

    this.master = ctx.createGain()
    this.master.gain.value = 0
    this.master.connect(output)
  }

  // ---------------------------------------------------------------------------
  // Asset loading
  // ---------------------------------------------------------------------------

  private async loadAudioBuffer(path: string, signal?: AbortSignal): Promise<AudioBuffer> {
    try {
      return await sharedAudioBufferCache.get(this.ctx, path, signal)
    } catch (error) {
      throw new Error(`[EngineMixer] Unable to load audio: ${path}`, { cause: error })
    }
  }

  private getLoopPath(sample: SampleWeight): string {
    const fileName =
      sample.kind === 'idle' ? 'idle.wav' : `${sample.rpm}rpm-${sample.kind}-load.wav`

    return `${this.profile.basePath}/loops/${fileName}`
  }

  private async loadLoops(signal?: AbortSignal): Promise<AudioBuffer[]> {
    const samples = mixWeights(this.profile, this.profile.idleRPM, 0)

    return Promise.all(
      samples.map((sample) => this.loadAudioBuffer(this.getLoopPath(sample), signal)),
    )
  }

  private async loadOneShots(signal?: AbortSignal): Promise<void> {
    const entries = Object.entries(this.profile.oneShots ?? {})

    await Promise.all(
      entries.map(async ([key, file]) => {
        if (!file) return

        const path = `${this.profile.basePath}/one-shots/${file}`

        try {
          const buffer = await this.loadAudioBuffer(path, signal)

          if (!this.disposed && !signal?.aborted) {
            this.shots.set(key, buffer)
          }
        } catch (error) {
          if (signal?.aborted) {
            throw error
          }

          console.warn('[EngineMixer] Optional sound unavailable:', path, error)
        }
      }),
    )
  }

  async load(signal?: AbortSignal): Promise<void> {
    if (this.disposed) return

    // Engine recordings are optional in public checkouts. A failed loop set
    // must not tear down the other vehicle mixers in EngineAudioManager.
    let buffers: AudioBuffer[]
    try {
      buffers = await this.loadLoops(signal)
    } catch (error) {
      if (this.disposed || signal?.aborted) return
      console.warn('[EngineMixer] Optional engine loops unavailable:', error)
      return
    }

    await this.loadOneShots(signal)

    if (this.disposed || signal?.aborted) return

    const startTime = this.ctx.currentTime + INITIAL_START_DELAY_SECONDS

    // Release any previously loaded loop voices.
    for (const voice of this.voices) {
      this.disposeVoice(voice)
    }

    this.voices = buffers.map((buffer) => this.createLoopVoice(buffer, startTime))
  }

  // ---------------------------------------------------------------------------
  // Audio voices
  // ---------------------------------------------------------------------------

  private createVoice(buffer: AudioBuffer, loop: boolean, volume: number): Voice {
    const source = this.ctx.createBufferSource()
    const gain = this.ctx.createGain()

    source.buffer = buffer
    source.loop = loop

    gain.gain.value = volume

    source.connect(gain)
    gain.connect(this.master)

    return { source, gain }
  }

  private createLoopVoice(buffer: AudioBuffer, startTime: number): Voice {
    const voice = this.createVoice(buffer, true, 0)

    voice.source.start(startTime)

    return voice
  }

  private disposeVoice(voice: Voice): void {
    voice.source.onended = null

    try {
      voice.source.stop()
    } catch {
      // The source may have already stopped.
    }

    voice.source.disconnect()
    voice.gain.disconnect()
  }

  // ---------------------------------------------------------------------------
  // Real-time engine mixing
  // ---------------------------------------------------------------------------

  update(state: EngineState): void {
    if (this.disposed || this.voices.length === 0) return

    const now = this.ctx.currentTime

    const weights = mixWeights(this.profile, state.rpm, state.load)

    weights.forEach((weight, index) => {
      const voice = this.voices[index]

      if (!voice) return

      voice.gain.gain.setTargetAtTime(weight.gain, now, MIX_SMOOTHING_SECONDS)

      voice.source.playbackRate.setTargetAtTime(weight.rate, now, MIX_SMOOTHING_SECONDS)
    })
  }

  // ---------------------------------------------------------------------------
  // Volume
  // ---------------------------------------------------------------------------

  volume(value: number): void {
    if (this.disposed) return

    const normalizedVolume = clamp(Number.isFinite(value) ? value : 0, 0, 1)

    const targetVolume = normalizedVolume * this.profile.volume

    this.master.gain.setTargetAtTime(targetVolume, this.ctx.currentTime, VOLUME_SMOOTHING_SECONDS)
  }

  // ---------------------------------------------------------------------------
  // One-shot sounds
  // ---------------------------------------------------------------------------

  play(key: string, volume = 0.4): void {
    if (this.disposed) return

    const buffer = this.shots.get(key)

    if (!buffer) return

    const voice = this.createVoice(buffer, false, clamp(volume, 0, 1))

    this.activeShots.add(voice)

    voice.source.onended = () => {
      this.activeShots.delete(voice)

      voice.source.disconnect()
      voice.gain.disconnect()
    }

    voice.source.start()
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  dispose(): void {
    if (this.disposed) return

    this.disposed = true

    for (const voice of this.voices) {
      this.disposeVoice(voice)
    }

    for (const voice of this.activeShots) {
      this.disposeVoice(voice)
    }

    this.voices = []
    this.activeShots.clear()
    this.shots.clear()

    this.master.disconnect()
  }
}
