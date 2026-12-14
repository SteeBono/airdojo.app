// Each vehicle owns its mixer state and output gain, while decoded audio buffers are shared.
import { SpatialAudioEmitter, type AudioPosition } from './SpatialAudioEmitter'
import { getVehicleAudioContext, resumeVehicleAudio } from './VehicleAudioContext'
import { MovementMixer } from './MovementMixer'
import { WindMixer } from './WindMixer'
import { BoostMixer } from './BoostMixer'
import { standardBoostProfile, type BoostAudioProfile } from './BoostAudioProfiles'
import { NeutralRevMixer } from './NeutralRevMixer'
import { EngineMixer } from './EngineMixer'
import { validateProfile, type EngineAudioProfile } from './EngineAudioProfiles'
import { VirtualTransmission, type EngineInput, type EngineState } from './VirtualTransmission'

/** Matches `EngineMixer`'s own `VOLUME_SMOOTHING_SECONDS` — avoids an audible click on mute/unmute. */
const MUTE_SMOOTHING_SECONDS = 0.04
// Simulated clutch engagement: audio only, never advances virtual gears.
const LAUNCH_BLEND_SECONDS = 0.85

export class EngineAudioManager {
  private ctx?: AudioContext

  private outputGain?: GainNode
  private spatialEmitter?: SpatialAudioEmitter
  private focused = true
  private muted = false
  /** Non-spatial callers retain the original graph and volume behavior. */
  private readonly spatial: boolean

  constructor(spatial = false) {
    this.spatial = spatial
  }

  setFocused(focused: boolean) {
    if (this.focused === focused) return
    this.focused = focused
    this.spatialEmitter?.setFocused(focused)
    this.windMixer?.setVolume(this.effectiveWindVolume())
  }

  private effectiveWindVolume() {
    return !this.spatial || this.focused ? this.windLevel : 0
  }

  updateSpatialPosition(position: AudioPosition, snap = false) {
    this.spatialEmitter?.updatePosition(position, snap)
  }

  invalidateSpatialPosition() {
    this.spatialEmitter?.invalidate()
  }
  private mixer?: EngineMixer
  private revMixer?: NeutralRevMixer
  private launch?: { rpm: number; elapsed: number }
  private revActive = false
  private flightEngineSilent = false
  private boostMixer?: BoostMixer
  private movementMixer?: MovementMixer
  private movementLevel = 1
  private windMixer?: WindMixer
  private windLevel = 1
  private boostLevel = 1
  private transmission?: VirtualTransmission
  private controller?: AbortController
  private paused = false
  private level = 1
  private engineGain = 1
  private lastLoad = 0
  private cooldown = 0
  private ready = false
  private disposed = false

  private applyVolume() {
    this.mixer?.volume(
      this.paused || this.revActive || this.flightEngineSilent ? 0 : this.level * this.engineGain,
    )
    this.revMixer?.volume(this.paused ? 0 : this.level)
  }

  async start(profile: EngineAudioProfile, boostProfile: BoostAudioProfile = standardBoostProfile) {
    if (this.disposed) throw new Error('EngineAudioManager disposed')
    validateProfile(profile)
    this.ctx = getVehicleAudioContext()
    resumeVehicleAudio()
    this.controller?.abort()
    this.mixer?.dispose()
    this.revMixer?.dispose()
    this.revMixer = undefined
    this.launch = undefined
    this.revActive = false
    this.flightEngineSilent = false
    this.boostMixer?.dispose()
    this.windMixer?.dispose()
    this.movementMixer?.dispose()
    this.ready = false
    if (!this.outputGain) {
      this.outputGain = this.ctx.createGain()
      this.outputGain.gain.value = this.muted ? 0 : 1
      if (this.spatial && typeof this.ctx.createPanner === 'function') {
        this.spatialEmitter = new SpatialAudioEmitter(this.ctx, this.outputGain)
        this.spatialEmitter.setFocused(this.focused)
      } else {
        this.outputGain.connect(this.ctx.destination)
      }
    }
    const output = this.outputGain
    const controller = new AbortController()
    this.controller = controller
    const mixer = new EngineMixer(this.ctx, profile, output)
    this.mixer = mixer
    if (profile.neutralRev) {
      const rev = new NeutralRevMixer(this.ctx, profile, profile.neutralRev, output)
      this.revMixer = rev
      void rev.load(profile.basePath, controller.signal).catch((error) => {
        if (!controller.signal.aborted)
          console.warn('[NeutralRev] Optional asset unavailable:', error)
        rev.dispose()
        if (this.revMixer === rev) this.revMixer = undefined
      })
    }
    const boost = new BoostMixer(this.ctx, boostProfile, output)
    this.boostMixer = boost
    boost.setVolume(this.boostLevel)
    boost.setPaused(this.paused)
    const wind = new WindMixer(this.ctx, output)
    this.windMixer = wind
    wind.setVolume(this.effectiveWindVolume())
    wind.setPaused(this.paused)
    const movement = new MovementMixer(this.ctx, output)
    this.movementMixer = movement
    movement.setVolume(this.movementLevel)
    movement.setPaused(this.paused)
    this.transmission = new VirtualTransmission(profile)
    this.lastLoad = 0
    this.cooldown = 0
    this.engineGain = 1
    try {
      // A missing boost asset must not prevent the engine from working.
      void boost.load(controller.signal).catch((error) => {
        if (!controller.signal.aborted) console.warn('[BoostAudio] Loop unavailable:', error)
        boost.dispose()
        if (this.boostMixer === boost) this.boostMixer = undefined
      })
      void wind.load(controller.signal).catch((error) => {
        if (!controller.signal.aborted) console.warn('[WindAudio] Loop unavailable:', error)
        wind.dispose()
        if (this.windMixer === wind) this.windMixer = undefined
      })
      void movement.load(controller.signal)
      await mixer.load(controller.signal)
      if (controller.signal.aborted) return
      this.ready = true
      mixer.update({
        rpm: profile.idleRPM,
        load: 0,
        gear: 1,
        shifted: false,
      })
      this.applyVolume()
      if (!this.paused && this.ctx.state === 'running') mixer.play('startup')
    } catch (e) {
      if (controller.signal.aborted) return
      controller.abort()
      mixer.dispose()
      this.revMixer?.dispose()
      this.revMixer = undefined
      boost.dispose()
      wind.dispose()
      movement.dispose()
      this.ready = false
      throw e
    }
  }

  update(input: EngineInput, dt: number): EngineState | undefined {
    if (!this.ready || this.paused || !this.transmission || this.ctx?.state !== 'running') return
    const state = this.transmission.update(input, dt)
    this.boostMixer?.update(input.isBoosting ?? false)
    this.windMixer?.update(input)
    this.movementMixer?.update(input)
    const gain = state.engineGain ?? 1
    const revActive = this.revMixer?.update(input, dt) ?? false
    const flightEngineSilent = this.revMixer?.suppressNormalEngine ?? false
    const launchRPM = this.revMixer?.launchRPM
    if (revActive || !input.isOnGround || input.throttle <= 0.1 || state.shifted) {
      this.launch = undefined
    } else if (launchRPM !== undefined) {
      this.launch = { rpm: launchRPM, elapsed: 0 }
    }
    let audibleState = state
    if (this.launch) {
      const remaining = Math.max(0, 1 - this.launch.elapsed / LAUNCH_BLEND_SECONDS)
      audibleState = {
        ...state,
        rpm: state.rpm + Math.max(0, this.launch.rpm - state.rpm) * remaining,
        load: state.load + (1 - state.load) * remaining,
      }
      this.launch.elapsed += Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0))
      if (remaining === 0) this.launch = undefined
    }
    this.mixer?.update(audibleState)
    if (
      gain !== this.engineGain ||
      revActive !== this.revActive ||
      flightEngineSilent !== this.flightEngineSilent
    ) {
      this.flightEngineSilent = flightEngineSilent
      this.revActive = revActive
      this.engineGain = gain
      this.applyVolume()
    }
    this.cooldown = Math.max(0, this.cooldown - Math.min(0.1, Math.max(0, dt || 0)))
    if (state.shifted && !revActive && !flightEngineSilent) this.mixer?.play('shift')
    if (
      !revActive &&
      !flightEngineSilent &&
      !state.shifted &&
      input.isOnGround &&
      this.lastLoad > 0.6 &&
      Math.abs(input.throttle) < 0.1 &&
      state.rpm > 3000 &&
      this.cooldown === 0
    ) {
      this.mixer?.play('overrun', 0.22)
      this.cooldown = 0.8
    }
    this.lastLoad = Math.abs(input.throttle)
    return state
  }

  setVolume(v: number) {
    this.level = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0
    this.applyVolume()
  }
  setBoostVolume(v: number) {
    this.boostLevel = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0
    this.boostMixer?.setVolume(this.boostLevel)
  }
  setWindVolume(v: number) {
    this.windLevel = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0
    this.windMixer?.setVolume(this.effectiveWindVolume())
  }
  setMovementVolume(v: number) {
    this.movementLevel = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0
    this.movementMixer?.setVolume(this.movementLevel)
  }
  setPaused(paused: boolean) {
    if (paused && !this.paused) {
      this.launch = undefined
      this.revMixer?.suspendPlayback()
    }
    this.paused = paused
    this.boostMixer?.setPaused(paused)
    this.windMixer?.setPaused(paused)
    this.movementMixer?.setPaused(paused)
    this.applyVolume()
  }
  /** Silences this vehicle's ENTIRE audio output (engine + boost + wind + movement) via the shared
   *  `outputGain` node, without touching `sceneVolume`/category volumes, the virtual transmission, or
   *  any mixer's own state — unmuting resumes exactly where the engine/RPM/gear state already was. */
  setMuted(muted: boolean) {
    this.muted = muted
    if (this.outputGain && this.ctx) {
      this.outputGain.gain.setTargetAtTime(
        muted ? 0 : 1,
        this.ctx.currentTime,
        MUTE_SMOOTHING_SECONDS,
      )
    }
  }
  reset() {
    this.revMixer?.reset()
    this.launch = undefined
    this.revActive = false
    this.flightEngineSilent = false
    this.transmission?.reset()
    this.boostMixer?.reset()
    this.windMixer?.reset()
    this.movementMixer?.reset()
    this.lastLoad = 0
    this.cooldown = 0
    this.engineGain = 1
    this.applyVolume()
  }
  async dispose() {
    this.disposed = true
    this.ready = false
    this.controller?.abort()
    this.mixer?.dispose()
    this.revMixer?.dispose()
    this.revMixer = undefined
    this.launch = undefined
    this.revActive = false
    this.flightEngineSilent = false
    this.boostMixer?.dispose()
    this.windMixer?.dispose()
    this.movementMixer?.dispose()
    this.spatialEmitter?.dispose()
    this.spatialEmitter = undefined
    this.outputGain?.disconnect()
    this.outputGain = undefined
    this.ctx = undefined // Shared context survives route changes.
  }
}
