import type { MovementTelemetry } from './MovementEvents'
import type { EngineAudioProfile } from './EngineAudioProfiles'

import { TRANSMISSION_SETTINGS as settings, GEAR_SHIFT_DURATION_MS } from './TransmissionSettings'

export interface EngineInput extends MovementTelemetry {
  speedKmh: number
  throttle: number
  isBoosting?: boolean
  /** Raw independent input intent, before signed throttle cancellation. */
  acceleratePressed?: boolean
  reversePressed?: boolean
}

export interface EngineState {
  rpm: number
  load: number
  gear: number
  shifted: boolean
  engineGain?: number
}

const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (a: number, b: number, dt: number, tau: number) =>
  lerp(a, b, 1 - Math.exp(-dt / tau))

export class VirtualTransmission {
  private readonly profile: EngineAudioProfile
  private rpm: number
  private load = 0
  private gear = 0
  private airborne = false
  private wasOnGround = false
  private protectedAirMs = 0
  private dodgeRecoveryMs = 0
  private groundJumpCandidate = false
  private groundDodge = false
  private limiterSeconds = 0
  private engineGain = 1
  private virtualGear = 0
  private virtualActive = false
  private virtualShift = false
  private shiftRemaining = 0
  private cooldownRemaining = 0
  private shiftStartRPM = 0
  private shiftTargetRPM = 0
  private timedElapsed = 0
  private timedStartRPM = 0
  private timedDelay = 0
  private timedActive = false
  private landingShiftRemaining: number | null = null

  constructor(profile: EngineAudioProfile) {
    this.profile = profile
    this.rpm = profile.idleRPM
  }

  reset(): void {
    this.rpm = this.profile.idleRPM
    this.load = 0
    this.gear = 0
    this.airborne = false
    this.wasOnGround = false
    this.protectedAirMs = 0
    this.dodgeRecoveryMs = 0
    this.groundJumpCandidate = false
    this.groundDodge = false
    this.limiterSeconds = 0
    this.engineGain = 1
    this.virtualGear = 0
    this.virtualActive = false
    this.virtualShift = false
    this.shiftRemaining = 0
    this.cooldownRemaining = 0
    this.shiftStartRPM = 0
    this.shiftTargetRPM = 0
    this.landingShiftRemaining = null
    this.resetTimedGear()
  }

  private resetTimedGear(): void {
    this.timedElapsed = 0
    this.timedStartRPM = this.rpm
    this.timedDelay = 0
    this.timedActive = false
  }

  private get timedDuration(): number | undefined {
    return settings.gearShiftIntervalsSeconds[this.gear]
  }

  private advanceTimedGear(throttle: number, dt: number): void {
    if (throttle <= 0.1 || this.timedDuration === undefined) {
      this.resetTimedGear()
      return
    }
    if (!this.timedActive) {
      // A new throttle press during a shift starts its own clock after recovery.
      if (this.shiftRemaining > 0) return
      this.timedActive = true
      this.timedStartRPM = this.rpm
    }
    this.timedElapsed += dt
  }

  private timedRPM(target: number): number {
    const duration = this.timedDuration ?? 1
    const progress = clamp(
      (this.timedElapsed - this.timedDelay) / Math.max(0.001, duration - this.timedDelay),
      0,
      1,
    )
    const scheduled = lerp(this.timedStartRPM, this.profile.shiftRPM, progress)
    // Do not simulate a high-speed rev climb when the car cannot accelerate.
    return Math.min(scheduled, target)
  }

  private get lastGear(): number {
    return settings.gearTopSpeedsKmh.length - 1
  }

  private get displayGear(): number {
    return this.gear + 1 + this.virtualGear
  }

  private updateVirtualMode(speed: number, throttle: number, onGround: boolean): void {
    const v = settings.virtualGears
    const active =
      onGround &&
      this.gear === this.lastGear &&
      throttle >= v.minThrottle &&
      speed >= (this.virtualActive ? v.deactivationSpeedKmh : v.activationSpeedKmh)

    if (!active && this.virtualActive) {
      this.virtualGear = 0
      // Cancel only a virtual shift, without resetting the current RPM.
      if (this.virtualShift) {
        this.shiftRemaining = 0
        this.cooldownRemaining = 0
        this.virtualShift = false
      }
    }
    this.virtualActive = active
  }

  private beginShift(nextGear: number, virtual = false, landing = false): void {
    const p = this.profile
    const isUpshift = virtual || nextGear > this.gear
    const multiplier = landing
      ? settings.landing.rpmDropMultiplier
      : virtual
        ? settings.virtualGears.rpmDropMultiplier
        : isUpshift
          ? (settings.upshiftRPMMultipliers[this.gear] ?? 0.65)
          : settings.downshiftRPMMultiplier

    this.shiftStartRPM = this.rpm
    this.shiftTargetRPM = clamp(this.rpm * multiplier, p.idleRPM, p.maxRPM)
    this.virtualShift = virtual
    if (virtual) this.virtualGear++
    else this.gear = nextGear

    this.shiftRemaining = GEAR_SHIFT_DURATION_MS / 1000
    this.cooldownRemaining = settings.gearShift.cooldownMs / 1000
    this.resetTimedGear()
    if ((isUpshift || landing) && !virtual && this.timedDuration !== undefined) {
      this.timedActive = true
      this.timedStartRPM = this.shiftTargetRPM
      this.timedDelay = (settings.gearShift.throttleCutMs + settings.gearShift.rpmDropMs) / 1000
    }
  }

  private updateGear(speed: number, throttle: number, onGround: boolean): boolean {
    if (!onGround || this.cooldownRemaining > 0 || this.shiftRemaining > 0) return false

    const p = this.profile
    const tops = settings.gearTopSpeedsKmh
    const currentTop = tops[this.gear] ?? 83
    const previousTop = tops[this.gear - 1] ?? 0
    const downshiftRatio = throttle < 0.1 ? 0.9 : 0.8
    const atShiftRPM = this.rpm >= p.shiftRPM * settings.upshiftRPMThreshold

    if (this.gear > 0 && speed < previousTop * downshiftRatio) {
      this.beginShift(this.gear - 1)
      return true
    }
    if (
      this.gear < this.lastGear &&
      speed >= currentTop &&
      throttle > 0.1 &&
      atShiftRPM &&
      this.timedActive &&
      this.timedElapsed + 1e-9 >= (this.timedDuration ?? 0)
    ) {
      this.beginShift(this.gear + 1)
      return true
    }
    if (this.virtualActive && atShiftRPM) {
      this.beginShift(this.gear, true)
      return true
    }
    return false
  }

  private calculateTargetRPM(speed: number, throttle: number, onGround: boolean): number {
    const p = this.profile
    if (!onGround) return p.idleRPM + (p.maxRPM - p.idleRPM) * throttle * 0.85
    if (this.virtualActive) return p.shiftRPM

    const top = settings.gearTopSpeedsKmh[this.gear] ?? 83
    const coupledRPM = clamp((speed / top) * p.shiftRPM, p.idleRPM, p.maxRPM)
    return Math.max(coupledRPM, p.idleRPM + throttle * 650)
  }

  private getRiseRate(speed: number, boostMultiplier: number): number {
    const v = settings.virtualGears
    if (this.virtualActive) {
      // Higher speed increases the rate, without changing the physical simulation.
      const speedProgress = clamp(
        (speed - v.activationSpeedKmh) / (v.maxSpeedKmh - v.activationSpeedKmh),
        0,
        1,
      )
      return (
        v.initialRiseRPMPerSecond *
        Math.pow(v.riseDecay, this.virtualGear) *
        lerp(1, 1.35, speedProgress) *
        boostMultiplier
      )
    }
    return settings.gearRPMRiseRates[this.gear] ?? 1800
  }

  private updateRPM(
    target: number,
    dt: number,
    limitRise: boolean,
    speed: number,
    boostMultiplier: number,
  ): void {
    const rate = this.getRiseRate(speed, boostMultiplier)
    if (this.shiftRemaining > 0) {
      this.updateShiftRPM(target, dt, rate)
      return
    }
    if (this.timedActive && this.timedDuration !== undefined) {
      const scheduled = this.timedRPM(target)
      // Follow the timed ramp; smooth decreases caused by loss of speed.
      this.rpm = clamp(
        scheduled < this.rpm
          ? smooth(this.rpm, scheduled, dt, settings.rpmSmoothingSeconds)
          : scheduled,
        this.profile.idleRPM,
        this.profile.maxRPM,
      )
      return
    }
    const next = smooth(this.rpm, target, dt, settings.rpmSmoothingSeconds)
    this.rpm = clamp(
      limitRise ? Math.min(next, this.rpm + rate * dt) : next,
      this.profile.idleRPM,
      this.profile.maxRPM,
    )
  }

  private updateShiftRPM(target: number, dt: number, rate: number): void {
    const s = settings.gearShift
    const elapsed = GEAR_SHIFT_DURATION_MS - this.shiftRemaining * 1000
    const dropEnd = s.throttleCutMs + s.rpmDropMs

    if (elapsed < s.throttleCutMs) {
      this.rpm = this.shiftStartRPM
      return
    }
    if (elapsed < dropEnd) {
      const progress = clamp((elapsed - s.throttleCutMs) / Math.max(1, s.rpmDropMs), 0, 1)
      this.rpm = lerp(this.shiftStartRPM, this.shiftTargetRPM, progress)
      return
    }
    if (elapsed - dt * 1000 < dropEnd) this.rpm = this.shiftTargetRPM

    if (this.timedActive && this.timedDuration !== undefined) {
      const scheduled = this.timedRPM(target)
      this.rpm = clamp(
        scheduled < this.rpm
          ? smooth(this.rpm, scheduled, dt, settings.rpmSmoothingSeconds)
          : scheduled,
        this.profile.idleRPM,
        this.profile.maxRPM,
      )
      return
    }
    const progress = clamp((elapsed - dropEnd) / Math.max(1, s.recoveryMs), 0, 1)
    const recoveryTarget = lerp(this.shiftTargetRPM, target, progress)
    this.rpm = Math.min(
      smooth(this.rpm, recoveryTarget, dt, settings.rpmSmoothingSeconds),
      this.rpm + rate * progress * dt,
    )
  }

  private calculateLoadMultiplier(): number {
    if (this.shiftRemaining <= 0) return 1
    const s = settings.gearShift
    const elapsed = GEAR_SHIFT_DURATION_MS - this.shiftRemaining * 1000
    const dropEnd = s.throttleCutMs + s.rpmDropMs
    if (elapsed < s.throttleCutMs) {
      return lerp(1, s.loadMultiplier, clamp(elapsed / Math.max(1, s.throttleCutMs), 0, 1))
    }
    if (elapsed < dropEnd) return s.loadMultiplier
    return lerp(s.loadMultiplier, 1, clamp((elapsed - dropEnd) / Math.max(1, s.recoveryMs), 0, 1))
  }

  update(input: EngineInput, delta: number): EngineState {
    const dt = clamp(Number.isFinite(delta) ? delta : 0, 0, 0.1)
    const speed = Number.isFinite(input.speedKmh) ? Math.abs(input.speedKmh) : 0
    const throttle = clamp(Number.isFinite(input.throttle) ? Math.abs(input.throttle) : 0, 0, 1)
    const boostMultiplier = input.isBoosting ? settings.boost.shiftProgressMultiplier : 1
    const air = settings.airborne
    const dodge = settings.dodge
    if (input.isOnGround) {
      this.groundJumpCandidate = false
      this.groundDodge = false
      this.protectedAirMs = 0
      this.dodgeRecoveryMs = 0
    } else {
      if (this.wasOnGround && !this.airborne) {
        this.groundJumpCandidate = true
        this.landingShiftRemaining = null
      }
      this.protectedAirMs += dt * 1000
      if (this.groundJumpCandidate && !this.airborne) {
        if (input.isFlipping && (this.groundDodge || this.protectedAirMs <= dodge.jumpGraceMs)) {
          this.groundDodge = true
          this.dodgeRecoveryMs = dodge.recoveryGraceMs
        } else {
          this.dodgeRecoveryMs = Math.max(0, this.dodgeRecoveryMs - dt * 1000)
        }
      }
    }
    this.wasOnGround = input.isOnGround
    const protectedJump =
      !input.isOnGround &&
      this.groundJumpCandidate &&
      !this.airborne &&
      this.protectedAirMs <= dodge.maxProtectedAirMs &&
      (this.groundDodge ? this.dodgeRecoveryMs > 0 : this.protectedAirMs <= dodge.jumpGraceMs)
    if (protectedJump) {
      this.engineGain = Math.min(1, this.engineGain + dt / (air.fadeInMs / 1000))
      // Freeze gear/shift clocks until touchdown; do not enter aerial mode.
      if (this.shiftRemaining <= 0) {
        const target = this.calculateTargetRPM(speed, throttle, true)
        const next = smooth(this.rpm, target, dt, settings.rpmSmoothingSeconds)
        this.rpm = clamp(
          Math.min(
            next,
            this.rpm + this.getRiseRate(speed, boostMultiplier) * dodge.rpmRiseMultiplier * dt,
          ),
          this.profile.idleRPM,
          this.profile.maxRPM,
        )
      }
      this.load = smooth(this.load, throttle, dt, settings.loadSmoothingSeconds)
      const b = settings.boost
      const progress = clamp(
        (speed - b.normalTopSpeedKmh) / (b.maxSpeedKmh - b.normalTopSpeedKmh),
        0,
        1,
      )
      return {
        rpm: lerp(this.rpm, this.profile.maxRPM, progress * b.highSpeedPitchLift),
        load: this.load,
        gear: this.displayGear,
        shifted: false,
        engineGain: this.engineGain,
      }
    }
    if (!input.isOnGround) {
      if (!this.airborne) {
        this.landingShiftRemaining = null
        this.resetTimedGear()
        this.airborne = true
        this.limiterSeconds = 0
        this.updateVirtualMode(speed, throttle, false)
        this.shiftRemaining = 0
        this.virtualShift = false
        this.cooldownRemaining = 0
      }
      const remainingRise = Math.max(0, this.profile.maxRPM - this.rpm)
      const riseTime = remainingRise / air.riseRPMPerSecond
      this.rpm = Math.min(this.profile.maxRPM, this.rpm + air.riseRPMPerSecond * dt)
      this.limiterSeconds += Math.max(0, dt - riseTime)
      const fadeElapsed = Math.max(0, this.limiterSeconds - air.limiterHoldMs / 1000)
      this.engineGain = Math.min(
        this.engineGain,
        clamp(1 - fadeElapsed / (air.fadeOutMs / 1000), 0, 1),
      )
      this.load = smooth(this.load, throttle, dt, settings.loadSmoothingSeconds)
      return {
        rpm: this.rpm,
        load: this.load,
        gear: this.displayGear,
        shifted: false,
        engineGain: this.engineGain,
      }
    }
    const justLanded = this.airborne
    const landingEligible =
      speed >= settings.landing.minSpeedKmh && (throttle > 0.1 || input.isBoosting === true)
    if (justLanded) {
      this.airborne = false
      this.limiterSeconds = 0
      // Avoid a new shift at the instant of touchdown.
      this.cooldownRemaining = settings.gearShift.cooldownMs / 1000
      this.landingShiftRemaining = landingEligible ? settings.landing.shiftDelayMs / 1000 : null
    }
    if (!landingEligible) this.landingShiftRemaining = null
    if (this.landingShiftRemaining !== null && !justLanded) {
      this.landingShiftRemaining = Math.max(0, this.landingShiftRemaining - dt)
    }
    this.engineGain = Math.min(1, this.engineGain + dt / (air.fadeInMs / 1000))
    const previousRemaining = this.shiftRemaining
    this.shiftRemaining = Math.max(0, this.shiftRemaining - dt)
    this.cooldownRemaining = Math.max(0, this.cooldownRemaining - dt)

    // Handle a frame that skips directly over the end of the drop phase.
    const s = settings.gearShift
    if (previousRemaining > 0 && this.shiftRemaining === 0) {
      const previousElapsed = GEAR_SHIFT_DURATION_MS - previousRemaining * 1000
      if (previousElapsed < s.throttleCutMs + s.rpmDropMs) this.rpm = this.shiftTargetRPM
      this.virtualShift = false
    }

    let shifted = false
    this.updateVirtualMode(speed, throttle, input.isOnGround)
    if (this.landingShiftRemaining !== null) {
      if (this.landingShiftRemaining <= 1e-9) {
        this.landingShiftRemaining = null
        // Re-engage the gear appropriate to the current ground speed.
        let nextGear = 0
        while (
          nextGear < this.lastGear &&
          speed >= (settings.gearTopSpeedsKmh[nextGear] ?? Infinity)
        )
          nextGear++
        this.beginShift(nextGear, false, true)
        shifted = true
      }
    } else {
      this.advanceTimedGear(throttle, dt * boostMultiplier)
      shifted = this.updateGear(speed, throttle, input.isOnGround)
    }
    this.updateVirtualMode(speed, throttle, input.isOnGround)

    const target = this.calculateTargetRPM(speed, throttle, input.isOnGround)
    if (this.landingShiftRemaining !== null) {
      const landingTarget = Math.max(
        target,
        this.profile.shiftRPM * settings.landing.minRevFraction,
      )
      this.rpm = smooth(this.rpm, landingTarget, dt, settings.rpmSmoothingSeconds)
    } else {
      this.updateRPM(target, dt, input.isOnGround && throttle > 0.1, speed, boostMultiplier)
    }
    this.load = smooth(
      this.load,
      throttle * this.calculateLoadMultiplier(),
      dt,
      settings.loadSmoothingSeconds,
    )

    // Lift only the audible RPM; keep the shift clock and thresholds unchanged.
    const boost = settings.boost
    const speedProgress = clamp(
      (speed - boost.normalTopSpeedKmh) / (boost.maxSpeedKmh - boost.normalTopSpeedKmh),
      0,
      1,
    )
    const audibleRPM = lerp(this.rpm, this.profile.maxRPM, speedProgress * boost.highSpeedPitchLift)

    return {
      rpm: audibleRPM,
      load: this.load,
      gear: this.displayGear,
      shifted,
      engineGain: this.engineGain,
    }
  }
}
