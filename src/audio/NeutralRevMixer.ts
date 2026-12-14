import { sharedAudioBufferCache } from './AudioBufferCache'
import type { EngineAudioProfile, NeutralRevAudioConfig } from './EngineAudioProfiles'
import type { EngineInput } from './VirtualTransmission'
import { TRANSMISSION_SETTINGS } from './TransmissionSettings'

type Mode = 'normal' | 'neutral' | 'airborne' | 'release'
interface Voice {
  source: AudioBufferSourceNode
  gain: GainNode
}

/** Per-vehicle playback; only decoded sample data is shared. */
export class NeutralRevMixer {
  private readonly ctx: AudioContext
  private readonly config: NeutralRevAudioConfig
  private readonly master: GainNode
  private readonly profileVolume: number
  private readonly idleRPM: number
  private readonly maxRPM: number
  /** One-frame handoff to the normal engine on a forward launch. */
  launchRPM?: number
  private buffer?: AudioBuffer
  private voice?: Voice
  private readonly voices = new Set<Voice>()
  private mode: Mode = 'normal'
  private startedAt = 0
  private startOffset = 0
  private grounded?: boolean
  private contactSeconds = 0
  private airborneSeconds = 0
  private flightDodged = false
  private flightExpired = false
  private disposed = false

  constructor(
    ctx: AudioContext,
    profile: EngineAudioProfile,
    config: NeutralRevAudioConfig,
    output: AudioNode,
  ) {
    this.ctx = ctx
    this.config = config
    this.profileVolume = profile.volume
    this.idleRPM = profile.idleRPM
    this.maxRPM = profile.maxRPM
    this.master = ctx.createGain()
    this.master.gain.value = 0
    this.master.connect(output)
  }

  async load(basePath: string, signal?: AbortSignal): Promise<void> {
    const buffer = await sharedAudioBufferCache.get(
      this.ctx,
      `${basePath}/${this.config.asset}`,
      signal,
    )
    if (this.disposed || signal?.aborted) return
    if (buffer.duration < this.config.releaseEnd) throw new Error('Neutral rev asset is too short')
    this.buffer = buffer
  }

  get active(): boolean {
    return this.mode !== 'normal'
  }

  /** Keep normal RPM loops silent after the takeoff limiter window, until landing. */
  get suppressNormalEngine(): boolean {
    return this.grounded === false && this.flightExpired
  }

  volume(value: number): void {
    const level = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
    this.master.gain.setTargetAtTime(
      level * this.profileVolume * this.config.volume,
      this.ctx.currentTime,
      0.04,
    )
  }

  private remove(voice: Voice): void {
    voice.source.onended = null
    try {
      voice.source.stop()
    } catch {
      /* already ended */
    }
    voice.source.disconnect()
    voice.gain.disconnect()
    this.voices.delete(voice)
  }

  private fadeCurrent(): void {
    const voice = this.voice
    this.voice = undefined
    if (!voice) return
    const now = this.ctx.currentTime
    if (typeof voice.gain.gain.cancelAndHoldAtTime === 'function') {
      voice.gain.gain.cancelAndHoldAtTime(now)
    } else {
      const value = voice.gain.gain.value
      voice.gain.gain.cancelScheduledValues(now)
      voice.gain.gain.setValueAtTime(value, now)
    }
    voice.gain.gain.linearRampToValueAtTime(0, now + this.config.crossfadeSeconds)
    voice.source.stop(now + this.config.crossfadeSeconds)
  }

  private play(mode: Exclude<Mode, 'normal'>, offset: number): void {
    if (!this.buffer) return
    this.fadeCurrent()
    const now = this.ctx.currentTime
    const source = this.ctx.createBufferSource()
    const gain = this.ctx.createGain()
    source.buffer = this.buffer
    source.loop = mode !== 'release'
    source.loopStart = this.config.loopStart
    source.loopEnd = this.config.loopEnd
    gain.gain.value = 0
    source.connect(gain)
    gain.connect(this.master)
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(1, now + this.config.crossfadeSeconds)
    const voice = { source, gain }
    this.voices.add(voice)
    this.voice = voice
    this.mode = mode
    this.startedAt = now
    this.startOffset = offset
    source.onended = () => {
      if (this.voice === voice) {
        this.voice = undefined
        this.mode = 'normal'
      }
      this.remove(voice)
    }
    if (mode === 'release') source.start(now, offset, this.config.releaseEnd - offset)
    else source.start(now, offset)
  }

  private position(): number {
    const elapsed = Math.max(0, this.ctx.currentTime - this.startedAt)
    const position = this.startOffset + elapsed
    if (this.mode === 'release' || position < this.config.loopEnd) return position
    return (
      this.config.loopStart +
      ((position - this.config.loopStart) % (this.config.loopEnd - this.config.loopStart))
    )
  }

  /** Match pitch approximately when interrupting an attack or release. The optional
   * measured pitch pairs are in [attack seconds, release seconds] order. */
  private match(position: number, fromRelease: boolean): number {
    const pairs = this.config.pitchPairs
    if (!pairs?.length) return fromRelease ? this.config.attackStart : this.config.releaseStart
    const axis = fromRelease ? 1 : 0
    const other = fromRelease ? 0 : 1
    const sorted = fromRelease ? [...pairs].reverse() : pairs
    const first = sorted[0]!
    const last = sorted[sorted.length - 1]!
    if (position <= first[axis]) return first[other]
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1]!,
        b = sorted[i]!
      if (position <= b[axis]) {
        const t = (position - a[axis]) / (b[axis] - a[axis])
        return a[other] + (b[other] - a[other]) * t
      }
    }
    return last[other]
  }

  /** Returns true while normal RPM loops should be crossfaded out. */
  update(input: EngineInput, dt: number): boolean {
    this.launchRPM = undefined
    if (!this.buffer || this.disposed) return false
    const frameSeconds = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0))
    const holdSeconds = TRANSMISSION_SETTINGS.airborne.limiterHoldMs / 1000
    if (this.grounded === undefined) {
      this.grounded = input.isOnGround
      // A spawn/reset in midair is not a new takeoff.
      if (!input.isOnGround) this.flightExpired = true
    }
    if (this.grounded !== input.isOnGround) {
      this.contactSeconds += frameSeconds
      if (this.contactSeconds >= 0.06) {
        this.grounded = input.isOnGround
        this.contactSeconds = 0
      }
    } else this.contactSeconds = 0
    if (this.grounded && input.isOnGround) {
      this.airborneSeconds = 0
      this.flightDodged = false
      this.flightExpired = false
    } else {
      // Count from the first airborne frame, not from throttle or boost activation.
      this.airborneSeconds += frameSeconds
      if (!input.isOnGround && (input.isFlipping || input.hasFlipped)) this.flightDodged = true
      if (!this.flightDodged && this.airborneSeconds + 1e-9 >= holdSeconds)
        this.flightExpired = true
    }
    const speed = Math.abs(input.speedKmh)
    const neutral =
      this.grounded &&
      (input.isOnGround || this.mode === 'neutral') &&
      input.acceleratePressed === true &&
      input.reversePressed === true &&
      speed <= (this.mode === 'neutral' ? 8 : 5)
    const airborne =
      !this.grounded &&
      !this.flightDodged &&
      !this.flightExpired &&
      (input.acceleratePressed === true || input.throttle > 0.1 || input.isBoosting === true)
    if (airborne) {
      if (this.mode !== 'airborne') this.play('airborne', this.config.loopStart)
    } else if (neutral) {
      if (this.mode !== 'neutral') {
        const offset =
          this.mode === 'release'
            ? this.match(this.position(), true)
            : this.mode === 'airborne'
              ? this.config.loopStart
              : (this.config.neutralEntryStart ?? this.config.attackStart)
        this.play('neutral', offset)
      }
    } else if (this.mode === 'neutral') {
      // A moving vehicle should immediately return to its normal drive sound.
      if (
        input.isOnGround &&
        input.acceleratePressed === true &&
        input.reversePressed !== true &&
        input.throttle > 0.1
      ) {
        // At the limiter use max RPM; for an early launch estimate the attack pitch.
        const fraction = Math.max(
          0,
          Math.min(
            1,
            (this.position() - this.config.attackStart) /
              (this.config.loopStart - this.config.attackStart),
          ),
        )
        this.launchRPM = this.idleRPM + (this.maxRPM - this.idleRPM) * fraction
        this.normal()
      } else if (speed > 8 || !this.grounded) this.normal()
      else {
        const position = this.position()
        const offset =
          position >= this.config.loopStart ? this.config.releaseStart : this.match(position, false)
        if (offset >= this.config.releaseEnd - this.config.crossfadeSeconds) this.normal()
        else this.play('release', Math.max(this.config.releaseStart, offset))
      }
    } else if (
      this.mode === 'airborne' ||
      (this.mode === 'release' && (!this.grounded || speed > 8))
    ) {
      this.normal()
    } else if (
      this.mode === 'release' &&
      this.position() >= this.config.releaseEnd - this.config.crossfadeSeconds
    ) {
      this.normal()
    }
    return this.active
  }

  private normal(): void {
    this.fadeCurrent()
    this.mode = 'normal'
  }

  /** Pause playback without rearming the takeoff window. */
  suspendPlayback(): void {
    this.launchRPM = undefined
    this.voice = undefined
    this.mode = 'normal'
    for (const voice of this.voices) this.remove(voice)
  }

  reset(): void {
    this.suspendPlayback()
    this.grounded = undefined
    this.contactSeconds = 0
    this.airborneSeconds = 0
    this.flightDodged = false
    this.flightExpired = false
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.reset()
    this.buffer = undefined
    this.master.disconnect()
  }
}
