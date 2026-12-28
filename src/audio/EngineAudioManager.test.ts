import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EngineMixer } from './EngineMixer'
import { EngineAudioManager } from './EngineAudioManager'
import { sedanProfile } from './EngineAudioProfiles'
import { TRANSMISSION_SETTINGS } from './TransmissionSettings'
import { sharedAudioBufferCache } from './AudioBufferCache'
import { BoostMixer } from './BoostMixer'
import { MovementMixer } from './MovementMixer'
import { WindMixer } from './WindMixer'
import { getVehicleAudioContext } from './VehicleAudioContext'

vi.mock('./VehicleAudioContext', () => ({
  getVehicleAudioContext: vi.fn(),
  resumeVehicleAudio: vi.fn(),
}))

vi.mock('./AudioBufferCache', () => ({
  sharedAudioBufferCache: {
    get: vi.fn(
      async () =>
        ({
          length: 1000,
          numberOfChannels: 2,
          sampleRate: 44100,
          duration: 6,
        }) as unknown as AudioBuffer,
    ),
  },
}))

function createFakeAudioParam(initial = 1) {
  const param = {
    value: initial,
    setTargetAtTime: vi.fn((target: number) => {
      param.value = target
    }),
    setValueAtTime: vi.fn((target: number) => {
      param.value = target
    }),
    cancelScheduledValues: vi.fn(),
    cancelAndHoldAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn((target: number) => {
      param.value = target
    }),
  }
  return param
}

function createFakeGainNode() {
  return {
    gain: createFakeAudioParam(1),
    connect: vi.fn(),
    disconnect: vi.fn(),
  }
}

function createFakeBufferSource() {
  return {
    buffer: null,
    loop: false,
    playbackRate: createFakeAudioParam(1),
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    onended: null as (() => void) | null,
  }
}

function createFakePanner() {
  return {
    positionX: createFakeAudioParam(0),
    positionY: createFakeAudioParam(0),
    positionZ: createFakeAudioParam(0),
    connect: vi.fn(),
    disconnect: vi.fn(),
  }
}

function createFakeAudioContext() {
  const createdPanners: ReturnType<typeof createFakePanner>[] = []
  const createdGains: ReturnType<typeof createFakeGainNode>[] = []
  return {
    currentTime: 0,
    state: 'running' as AudioContextState,
    destination: {},
    createdGains,
    createdPanners,
    createPanner: vi.fn(() => {
      const panner = createFakePanner()
      createdPanners.push(panner)
      return panner
    }),
    createGain: vi.fn(() => {
      const g = createFakeGainNode()
      createdGains.push(g)
      return g
    }),
    createBufferSource: vi.fn(() => createFakeBufferSource()),
  }
}

const baseInput = {
  speedKmh: 80,
  throttle: 1,
  isOnGround: true,
  isBoosting: false,
  isFlipping: false,
  hasJumped: false,
  hasDoubleJumped: false,
  hasFlipped: false,
}

describe('EngineAudioManager — per-vehicle mute', () => {
  beforeEach(() => {
    vi.mocked(getVehicleAudioContext).mockReset()
  })

  it("muting one vehicle's output does not affect a different vehicle's output", async () => {
    const ctxA = createFakeAudioContext()
    const ctxB = createFakeAudioContext()
    vi.mocked(getVehicleAudioContext)
      .mockReturnValueOnce(ctxA as unknown as AudioContext)
      .mockReturnValueOnce(ctxB as unknown as AudioContext)

    const managerA = new EngineAudioManager()
    const managerB = new EngineAudioManager()
    await managerA.start(sedanProfile)
    await managerB.start(sedanProfile)

    const outputGainA = ctxA.createdGains[0]!
    const outputGainB = ctxB.createdGains[0]!

    managerA.setMuted(true)

    expect(outputGainA.gain.value).toBe(0)
    expect(outputGainB.gain.value).toBe(1) // untouched

    await managerA.dispose()
    await managerB.dispose()
  })

  it('every mixer (engine, neutral rev, boost, wind, movement) is routed through the SAME output gain node', async () => {
    const ctx = createFakeAudioContext()
    vi.mocked(getVehicleAudioContext).mockReturnValue(ctx as unknown as AudioContext)

    const manager = new EngineAudioManager()
    await manager.start(sedanProfile)
    const outputGain = ctx.createdGains[0]!

    // Every mixer's own top-level gain node (EngineMixer's `master`, BoostMixer's `master`, WindMixer's
    // `gain`, MovementMixer's `master`, NeutralRevMixer's `master`) must connect INTO the shared output gain — not directly into
    // `ctx.destination`, and not each mixer creating/using its own separate path to destination.
    const gainsConnectedToOutput = ctx.createdGains.filter(
      (g) => g !== outputGain && g.connect.mock.calls.some(([arg]) => arg === outputGain),
    )
    expect(gainsConnectedToOutput).toHaveLength(5)

    await manager.dispose()
  })

  it('unmuting restores the output gain without recreating mixers or resetting the virtual transmission (RPM/gear)', async () => {
    const ctx = createFakeAudioContext()
    vi.mocked(getVehicleAudioContext).mockReturnValue(ctx as unknown as AudioContext)

    const manager = new EngineAudioManager()
    await manager.start(sedanProfile)
    const outputGain = ctx.createdGains[0]!
    const gainCountBeforeMuteToggle = ctx.createdGains.length

    // Drive RPM away from idle before touching mute at all.
    manager.update(baseInput, 0.1)
    manager.update(baseInput, 0.1)

    manager.setMuted(true)
    expect(outputGain.gain.value).toBe(0)

    manager.setMuted(false)
    expect(outputGain.gain.value).toBe(1)

    // No new gain nodes were created by the mute/unmute cycle — the mixers themselves were never torn
    // down and recreated.
    expect(ctx.createdGains.length).toBe(gainCountBeforeMuteToggle)

    const stateAfterUnmute = manager.update(baseInput, 0.1)

    // If muting had reconstructed `this.transmission` (`new VirtualTransmission(profile)`), RPM would
    // have snapped back down to `profile.idleRPM`. It must instead continue from where it already was.
    expect(stateAfterUnmute!.rpm).toBeGreaterThan(sedanProfile.idleRPM + 500)

    await manager.dispose()
  })

  it('keeps the normal engine muted after the airborne limiter expires, even when volume changes', async () => {
    const ctx = createFakeAudioContext()
    vi.mocked(getVehicleAudioContext).mockReturnValue(ctx as unknown as AudioContext)
    const manager = new EngineAudioManager()
    await manager.start(sedanProfile)
    const engineMaster = ctx.createdGains[1]!
    const air = { ...baseInput, isOnGround: false }
    manager.update(baseInput, 0.1)
    for (let i = 0; i < Math.ceil(TRANSMISSION_SETTINGS.airborne.limiterHoldMs / 100); i++)
      manager.update(air, 0.1)
    expect(engineMaster.gain.value).toBe(0)
    manager.setVolume(0.8)
    manager.setPaused(true)
    manager.setPaused(false)
    manager.update({ ...air, isBoosting: true }, 0.1)
    expect(engineMaster.gain.value).toBe(0)
    manager.update(baseInput, 0.1)
    expect(engineMaster.gain.value).toBeGreaterThan(0)
    await manager.dispose()
  })

  it('blends high launch RPM into normal driving without changing transmission state', async () => {
    const ctx = createFakeAudioContext()
    vi.mocked(getVehicleAudioContext).mockReturnValue(ctx as unknown as AudioContext)
    const spy = vi.spyOn(EngineMixer.prototype, 'update')
    const manager = new EngineAudioManager()
    try {
      await manager.start(sedanProfile)
      const neutral = {
        ...baseInput,
        speedKmh: 0,
        throttle: 0,
        acceleratePressed: true,
        reversePressed: true,
      }
      manager.update(neutral, 0.1)
      ctx.currentTime = 2
      const forward = {
        ...neutral,
        throttle: 1,
        reversePressed: false,
      }
      const state = manager.update(forward, 0.1)!
      expect(spy.mock.calls.at(-1)?.[0].rpm).toBe(sedanProfile.maxRPM)
      expect(state.rpm).toBeLessThan(sedanProfile.maxRPM)
      let final = state
      for (let i = 0; i < 10; i++) final = manager.update(forward, 0.1)!
      expect(spy.mock.calls.at(-1)?.[0].rpm).toBe(final.rpm)
    } finally {
      await manager.dispose()
      spy.mockRestore()
    }
  })
  it('dispose() disconnects the output gain node', async () => {
    const ctx = createFakeAudioContext()
    vi.mocked(getVehicleAudioContext).mockReturnValue(ctx as unknown as AudioContext)

    const manager = new EngineAudioManager()
    await manager.start(sedanProfile)
    const outputGain = ctx.createdGains[0]!

    await manager.dispose()

    expect(outputGain.disconnect).toHaveBeenCalled()
  })

  it('setMuted() before start() is honored once the output gain node is created', async () => {
    const ctx = createFakeAudioContext()
    vi.mocked(getVehicleAudioContext).mockReturnValue(ctx as unknown as AudioContext)

    const manager = new EngineAudioManager()
    manager.setMuted(true) // called before start() resolves/creates the output gain node at all
    await manager.start(sedanProfile)

    const outputGain = ctx.createdGains[0]!
    expect(outputGain.gain.value).toBe(0)

    await manager.dispose()
  })
})

describe('EngineAudioManager — spatial routing', () => {
  it('keeps focus, wind, mute and playback state independent on the shared context', async () => {
    const ctx = createFakeAudioContext()
    vi.mocked(getVehicleAudioContext).mockReturnValue(ctx as unknown as AudioContext)
    const wind = vi.spyOn(WindMixer.prototype, 'setVolume')
    const a = new EngineAudioManager(true)
    const b = new EngineAudioManager(true)
    try {
      b.setFocused(false)
      b.setWindVolume(0.7)
      await a.start(sedanProfile)
      const bIndex = ctx.createdGains.length
      await b.start(sedanProfile)
      const [pannerA, pannerB] = ctx.createdPanners
      const [outA, spatialA, focusA] = ctx.createdGains
      const outB = ctx.createdGains[bIndex]!
      const spatialB = ctx.createdGains[bIndex + 1]!
      const focusB = ctx.createdGains[bIndex + 2]!
      expect(wind.mock.calls.at(-1)?.[0]).toBe(0)
      expect(outA!.connect).toHaveBeenCalledWith(pannerA)
      expect(outB.connect).toHaveBeenCalledWith(pannerB)
      expect(focusA!.gain.value).toBe(0) // no sound before valid pose
      a.updateSpatialPosition({ x: 1, y: 2, z: 3 })
      b.updateSpatialPosition({ x: -9, y: 2, z: 3 })
      expect(pannerA!.positionX.value).toBe(1)
      expect(pannerB!.positionX.value).toBe(-9)
      expect(focusA!.gain.value).toBe(1)
      expect(spatialA!.gain.value).toBe(0)
      expect(focusB.gain.value).toBe(0)
      expect(spatialB.gain.value).toBe(1)
      const nodes = ctx.createdGains.length
      a.setFocused(false)
      b.setFocused(true)
      expect(wind.mock.calls.at(-1)?.[0]).toBe(0.7)
      expect(focusA!.gain.value).toBe(0)
      expect(spatialA!.gain.value).toBe(1)
      expect(focusB.gain.value).toBe(1)
      expect(spatialB.gain.value).toBe(0)
      b.setMuted(true)
      expect(outA!.gain.value).toBe(1)
      expect(outB.gain.value).toBe(0)
      expect(ctx.createdGains.length).toBe(nodes)
      b.invalidateSpatialPosition()
      expect(focusB.gain.value).toBe(0)
      b.updateSpatialPosition({ x: 100, y: 0, z: 0 }, true)
      expect(pannerB!.positionX.setValueAtTime).toHaveBeenLastCalledWith(100, ctx.currentTime)
      await a.dispose()
      expect(pannerA!.disconnect).toHaveBeenCalled()
      expect(pannerB!.disconnect).not.toHaveBeenCalled()
    } finally {
      await b.dispose()
      wind.mockRestore()
    }
  })
})

it('keeps boost, wind and movement active when an optional engine loop is missing', async () => {
  const ctx = createFakeAudioContext()
  vi.mocked(getVehicleAudioContext).mockReturnValueOnce(ctx as unknown as AudioContext)
  const get = vi.mocked(sharedAudioBufferCache.get)
  const original = get.getMockImplementation()!
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const boost = vi.spyOn(BoostMixer.prototype, 'update')
  const wind = vi.spyOn(WindMixer.prototype, 'update')
  const movement = vi.spyOn(MovementMixer.prototype, 'update')
  const manager = new EngineAudioManager()
  try {
    get.mockImplementation((ctx, url, signal) =>
      url.endsWith('/loops/idle.wav')
        ? Promise.reject(new Error('Missing local recording'))
        : original(ctx, url, signal),
    )
    await manager.start(sedanProfile)
    const input = { ...baseInput, isBoosting: true }
    expect(manager.update(input, 1 / 120)).toBeDefined()
    expect(warning).toHaveBeenCalledWith(
      '[EngineMixer] Optional engine loops unavailable:',
      expect.any(Error),
    )
    expect(boost).toHaveBeenCalledWith(true)
    expect(wind).toHaveBeenCalledWith(input)
    expect(movement).toHaveBeenCalledWith(input)
    manager.setPaused(true)
    expect(manager.update(input, 1 / 120)).toBeUndefined()
    expect(boost).toHaveBeenCalledTimes(1)
  } finally {
    get.mockImplementation(original)
    warning.mockRestore()
    boost.mockRestore()
    movement.mockRestore()
    wind.mockRestore()
    await manager.dispose()
  }
})
