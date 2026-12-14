import { sharedAudioBufferCache } from './AudioBufferCache'
import { getListenerPosition } from './SpatialListenerPose'
import { SPATIAL_AUDIO_SETTINGS as SPATIAL } from './SpatialAudioSettings'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { useSettingsStore } from '@/state/settingsStore'

import {
  IMPACT_AUDIO,
  BALL_IMPACT_SPATIAL,
  impactDistanceGain,
  impactGain,
  type ImpactSound,
} from './impactAudioSettings'
export { IMPACT_AUDIO } from './impactAudioSettings'
interface Voice {
  source: AudioBufferSourceNode
  gain: GainNode
  panner: PannerNode
}
/** One-shot spatial audio; contact point is in native RocketSim units (Z-up). */
export class ImpactAudio {
  private buffers = new Map<ImpactSound, AudioBuffer>()
  private voices = new Set<Voice>()
  private abort = new AbortController()
  private disposed = false
  private master: GainNode
  private unsubscribe: () => void
  private ctx: AudioContext

  constructor(ctx: AudioContext) {
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.connect(ctx.destination)
    const update = () => {
      const a = useSettingsStore.getState().audioSettings
      this.master.gain.setTargetAtTime(a.masterVolume * a.movementVolume, ctx.currentTime, 0.015)
    }
    this.master.gain.value =
      useSettingsStore.getState().audioSettings.masterVolume *
      useSettingsStore.getState().audioSettings.movementVolume
    this.unsubscribe = useSettingsStore.subscribe((s, p) => {
      if (s.audioSettings !== p.audioSettings) update()
    })
    for (const kind of Object.keys(IMPACT_AUDIO.sounds) as ImpactSound[]) {
      const url = `${IMPACT_AUDIO.basePath}/${IMPACT_AUDIO.sounds[kind].file}`
      void sharedAudioBufferCache
        .get(ctx, url, this.abort.signal)
        .then((b) => {
          if (!this.disposed) this.buffers.set(kind, b)
        })
        .catch((e) => {
          if (!this.disposed) console.warn('[ImpactAudio] Sample unavailable:', url, e)
        })
    }
  }
  play(kind: ImpactSound, point: readonly [number, number, number], strength: number) {
    if (this.disposed || this.ctx.state !== 'running' || !point.every(Number.isFinite)) return
    const buffer = this.buffers.get(kind),
      level = impactGain(kind, strength)
    if (!buffer || !level || this.master.gain.value === 0) return
    const x = point[0] * UU_TO_SCENE,
      y = point[2] * UU_TO_SCENE,
      z = -point[1] * UU_TO_SCENE
    const l = getListenerPosition(this.ctx),
      d = Math.hypot(x - l.x, y - l.y, z - l.z)
    const spatial = kind === 'ballSurface' ? BALL_IMPACT_SPATIAL : SPATIAL
    const distanceGain = impactDistanceGain(d, spatial.audibleFadeStart, spatial.audibleDistance)
    if (!distanceGain) return
    if (this.voices.size >= IMPACT_AUDIO.maxVoices) {
      const oldest = this.voices.values().next().value
      if (oldest) this.release(oldest, true)
    }
    const source = this.ctx.createBufferSource(),
      gain = this.ctx.createGain(),
      panner = this.ctx.createPanner()
    source.buffer = buffer
    source.playbackRate.value = 0.94 + Math.random() * 0.12
    gain.gain.value = level * distanceGain
    panner.panningModel = SPATIAL.panningModel
    panner.distanceModel = SPATIAL.distanceModel
    panner.refDistance = spatial.refDistance
    panner.maxDistance = spatial.maxDistance
    panner.rolloffFactor = spatial.rolloffFactor
    if (panner.positionX) {
      panner.positionX.value = x
      panner.positionY.value = y
      panner.positionZ.value = z
    } else panner.setPosition(x, y, z)
    source.connect(gain)
    gain.connect(panner)
    panner.connect(this.master)
    const voice = { source, gain, panner }
    this.voices.add(voice)
    source.onended = () => this.release(voice, false)
    source.start()
  }
  private release(v: Voice, stop: boolean) {
    if (!this.voices.delete(v)) return
    v.source.onended = null
    if (stop)
      try {
        v.source.stop()
      } catch {
        /* Already ended. */
      }
    v.source.disconnect()
    v.gain.disconnect()
    v.panner.disconnect()
  }
  reset() {
    for (const v of this.voices) this.release(v, true)
  }
  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.abort.abort()
    this.unsubscribe()
    this.reset()
    this.buffers.clear()
    this.master.disconnect()
  }
}
