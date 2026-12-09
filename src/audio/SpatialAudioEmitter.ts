import { getListenerPosition } from './SpatialListenerPose'
import { SPATIAL_AUDIO_SETTINGS as settings } from './SpatialAudioSettings'

export interface AudioPosition {
  x: number
  y: number
  z: number
}

/** A single spatial voice per vehicle, with a centered, unattenuated focus bypass.
 * Both paths are downstream of the manager's existing per-vehicle mute gain.
 * The emitter never owns playback sources or transmission state. */
export class SpatialAudioEmitter {
  private readonly panner: PannerNode
  private readonly spatialGain: GainNode
  private readonly focusGain: GainNode
  private focused = false
  private positioned = false
  private disposed = false
  private distanceGain = 1
  private lastSpatial = 0
  private lastLocal = 0
  private readonly ctx: AudioContext
  private readonly input: AudioNode

  constructor(ctx: AudioContext, input: AudioNode) {
    this.ctx = ctx
    this.input = input
    this.panner = ctx.createPanner()
    this.panner.panningModel = settings.panningModel
    this.panner.distanceModel = settings.distanceModel
    this.panner.refDistance = settings.refDistance
    this.panner.maxDistance = settings.maxDistance
    this.panner.rolloffFactor = settings.rolloffFactor
    this.panner.coneInnerAngle = 360
    this.panner.coneOuterAngle = 360
    this.panner.coneOuterGain = 1
    this.spatialGain = ctx.createGain()
    this.focusGain = ctx.createGain()
    this.spatialGain.gain.value = 0
    this.focusGain.gain.value = 0
    input.connect(this.panner)
    this.panner.connect(this.spatialGain)
    this.spatialGain.connect(ctx.destination)
    input.connect(this.focusGain)
    this.focusGain.connect(ctx.destination)
  }

  private route(immediate: boolean) {
    const now = this.ctx.currentTime
    const spatial = this.positioned && !this.focused ? this.distanceGain : 0
    const local = this.positioned && this.focused ? 1 : 0
    for (const [param, target, previous] of [
      [this.spatialGain.gain, spatial, this.lastSpatial],
      [this.focusGain.gain, local, this.lastLocal],
    ] as const) {
      if (!immediate && target === previous) continue
      if (immediate) {
        param.cancelScheduledValues(now)
        param.setValueAtTime(target, now)
      } else {
        param.cancelScheduledValues(now)
        param.setTargetAtTime(target, now, settings.focusSmoothingSeconds)
        if (target === 0) param.setValueAtTime(0, now + 5 * settings.focusSmoothingSeconds)
      }
    }
    this.lastSpatial = spatial
    this.lastLocal = local
  }

  setFocused(focused: boolean) {
    if (this.disposed || focused === this.focused) return
    this.focused = focused
    this.route(false)
  }

  updatePosition(position: AudioPosition, snap = false) {
    if (this.disposed) return
    if (![position.x, position.y, position.z].every(Number.isFinite)) {
      this.invalidate()
      return
    }
    const first = !this.positioned
    const now = this.ctx.currentTime
    // Snap on spawn/respawn, otherwise smooth between rendered positions.
    if (this.panner.positionX) {
      for (const [param, value] of [
        [this.panner.positionX, position.x],
        [this.panner.positionY, position.y],
        [this.panner.positionZ, position.z],
      ] as const) {
        if (snap || first) {
          param.cancelScheduledValues(now)
          param.setValueAtTime(value, now)
        } else {
          param.setTargetAtTime(value, now, settings.smoothingSeconds)
        }
      }
    } else {
      this.panner.setPosition(position.x, position.y, position.z)
    }
    this.positioned = true
    const listener = getListenerPosition(this.ctx)
    const distance = Math.hypot(
      position.x - listener.x,
      position.y - listener.y,
      position.z - listener.z,
    )
    const t = Math.max(
      0,
      Math.min(
        1,
        (distance - settings.audibleFadeStart) /
          (settings.audibleDistance - settings.audibleFadeStart),
      ),
    )
    this.distanceGain = 1 - t * t * (3 - 2 * t)
    this.route(false)
  }

  invalidate() {
    if (this.disposed || !this.positioned) return
    this.positioned = false
    this.route(true)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.input.disconnect(this.panner)
    this.input.disconnect(this.focusGain)
    this.panner.disconnect()
    this.spatialGain.disconnect()
    this.focusGain.disconnect()
  }
}
