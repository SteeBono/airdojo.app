import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NeutralRevMixer } from './NeutralRevMixer'
import { sedanProfile } from './EngineAudioProfiles'
import { TRANSMISSION_SETTINGS } from './TransmissionSettings'
import { sharedAudioBufferCache } from './AudioBufferCache'
import type { EngineInput } from './VirtualTransmission'

vi.mock('./AudioBufferCache', () => ({ sharedAudioBufferCache: { get: vi.fn() } }))
const config = sedanProfile.neutralRev!
const holdFrames = Math.ceil(TRANSMISSION_SETTINGS.airborne.limiterHoldMs / 100)
const input: EngineInput = {
  speedKmh: 0,
  throttle: 0,
  isOnGround: true,
  isFlipping: false,
  hasJumped: false,
  hasDoubleJumped: false,
  hasFlipped: false,
}
const both = {
  ...input,
  acceleratePressed: true,
  reversePressed: true,
}
function fixture() {
  const param = () => ({
    value: 0,
    setTargetAtTime: vi.fn(),
    setValueAtTime: vi.fn(),
    cancelAndHoldAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  })
  const gain = () => ({
    gain: param(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  })
  const source = () => ({
    buffer: null,
    loop: false,
    loopStart: 0,
    loopEnd: 0,
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn((_when: number, _offset: number, _duration?: number) => {}),
    stop: vi.fn(),
    onended: null,
  })
  const sources: ReturnType<typeof source>[] = []
  const output = gain()
  const ctx = {
    currentTime: 0,
    createGain: gain,
    createBufferSource: () => {
      const s = source()
      sources.push(s)
      return s
    },
  }
  const mixer = new NeutralRevMixer(
    ctx as unknown as AudioContext,
    sedanProfile,
    config,
    output as unknown as AudioNode,
  )
  return { mixer, ctx, sources }
}
describe('NeutralRevMixer', () => {
  beforeEach(() => {
    vi.mocked(sharedAudioBufferCache.get)
      .mockReset()
      .mockResolvedValue({ duration: 6 } as AudioBuffer)
  })
  it('requires both raw inputs and low speed, not zero signed throttle', async () => {
    const { mixer, sources } = fixture()
    await mixer.load(sedanProfile.basePath)
    expect(mixer.update(input, 0.1)).toBe(false)
    expect(mixer.update({ ...both, speedKmh: 20 }, 0.1)).toBe(false)
    expect(mixer.update(both, 0.1)).toBe(true)
    expect(sources[0]!.start).toHaveBeenCalledWith(
      0,
      config.neutralEntryStart ?? config.attackStart,
    )
    expect(sources[0]!.loop).toBe(true)
    expect(sources[0]!.loopStart).toBe(config.loopStart)
    expect(sources[0]!.loopEnd).toBe(config.loopEnd)
    mixer.dispose()
  })
  it('sustains one source, releases early at a matching offset and supports reactivation', async () => {
    const { mixer, ctx, sources } = fixture()
    await mixer.load(sedanProfile.basePath)
    mixer.update(both, 0.1)
    ctx.currentTime = 0.5
    mixer.update(both, 0.1)
    expect(sources).toHaveLength(1)
    mixer.update(input, 0.1)
    expect(sources[1]!.loop).toBe(false)
    expect(sources[1]!.start.mock.calls[0]?.[1]).toBeGreaterThan(config.releaseStart)
    ctx.currentTime = 0.6
    mixer.update(both, 0.1)
    expect(sources[2]!.start.mock.calls[0]?.[1]).toBeGreaterThan(config.attackStart)
    ctx.currentTime = 8
    mixer.update(both, 0.1)
    expect(sources).toHaveLength(3)
    mixer.reset()
    expect(mixer.active).toBe(false)
    for (const s of sources) expect(s.disconnect).toHaveBeenCalled()
    mixer.dispose()
  })
  it('hands off limiter RPM on forward launch without playing the release sample', async () => {
    const { mixer, ctx, sources } = fixture()
    await mixer.load(sedanProfile.basePath)
    mixer.update(both, 0.1)
    ctx.currentTime = 2
    const forward = { ...both, reversePressed: false, throttle: 1 }
    expect(mixer.update(forward, 0.1)).toBe(false)
    expect(mixer.launchRPM).toBe(sedanProfile.maxRPM)
    expect(sources).toHaveLength(1)
    expect(sources[0]!.stop).toHaveBeenCalled()
    mixer.update(forward, 0.1)
    expect(mixer.launchRPM).toBeUndefined()
    mixer.dispose()
  })
  it('uses the limiter directly in air, debounces contact and exits on landing', async () => {
    const { mixer, sources } = fixture()
    await mixer.load(sedanProfile.basePath)
    const air = { ...input, isOnGround: false, throttle: 1 }
    mixer.update(input, 0.1)
    expect(mixer.update(air, 0.1)).toBe(true)
    expect(sources[0]!.start).toHaveBeenCalledWith(0, config.loopStart)
    expect(mixer.update({ ...air, isOnGround: true }, 0.02)).toBe(true)
    expect(mixer.update(air, 0.02)).toBe(true)
    expect(sources).toHaveLength(1)
    expect(mixer.update({ ...air, isOnGround: true }, 0.1)).toBe(false)
    expect(sources[0]!.stop).toHaveBeenCalled()
    mixer.dispose()
  })
  it('expires after the configured hold from takeoff, does not rearm on boost, pause or contact jitter, and rearms on landing', async () => {
    const { mixer, sources } = fixture()
    await mixer.load(sedanProfile.basePath)
    const air = { ...input, isOnGround: false, throttle: 1 }
    mixer.update(input, 0.1)
    for (let i = 0; i < holdFrames - 1; i++) expect(mixer.update(air, 0.1)).toBe(true)
    expect(mixer.update(air, 0.1)).toBe(false)
    expect(mixer.suppressNormalEngine).toBe(true)
    expect(sources[0]!.stop).toHaveBeenCalled()
    mixer.suspendPlayback()
    expect(mixer.update({ ...air, throttle: 0 }, 0.1)).toBe(false)
    expect(mixer.update({ ...air, isBoosting: true }, 0.1)).toBe(false)
    expect(mixer.update(input, 0.02)).toBe(false)
    expect(mixer.update(air, 0.1)).toBe(false)
    expect(sources).toHaveLength(1)
    mixer.update(input, 0.1)
    expect(mixer.suppressNormalEngine).toBe(false)
    expect(mixer.update(air, 0.1)).toBe(true)
    expect(sources).toHaveLength(2)
    mixer.dispose()
  })
  it('does not start a new window on late throttle, a midair spawn or a dodge', async () => {
    const { mixer, sources } = fixture()
    await mixer.load(sedanProfile.basePath)
    const air = { ...input, isOnGround: false }
    expect(mixer.update({ ...air, throttle: 1 }, 0.1)).toBe(false)
    mixer.update(input, 0.1)
    for (let i = 0; i < holdFrames; i++) mixer.update(air, 0.1)
    expect(mixer.update({ ...air, throttle: 1 }, 0.1)).toBe(false)
    mixer.update(input, 0.1)
    expect(mixer.update({ ...air, throttle: 1, isFlipping: true }, 0.1)).toBe(false)
    expect(mixer.update({ ...air, throttle: 1, hasFlipped: true }, 0.1)).toBe(false)
    expect(mixer.update({ ...air, throttle: 1 }, 0.1)).toBe(false)
    expect(sources).toHaveLength(0)
    mixer.dispose()
  })
  it('cancels the limiter if a dodge starts after takeoff', async () => {
    const { mixer, sources } = fixture()
    await mixer.load(sedanProfile.basePath)
    const air = { ...input, isOnGround: false, throttle: 1 }
    mixer.update(input, 0.1)
    expect(mixer.update(air, 0.1)).toBe(true)
    expect(mixer.update({ ...air, isFlipping: true }, 0.1)).toBe(false)
    expect(mixer.update(air, 0.1)).toBe(false)
    expect(sources).toHaveLength(1)
    expect(mixer.suppressNormalEngine).toBe(false)
    mixer.dispose()
  })
  it('shares buffer data but not playback state; unloaded asset falls back', async () => {
    const a = fixture(),
      b = fixture()
    expect(a.mixer.update(both, 0.1)).toBe(false)
    await Promise.all([a.mixer.load(sedanProfile.basePath), b.mixer.load(sedanProfile.basePath)])
    a.mixer.update(both, 0.1)
    expect(b.sources).toHaveLength(0)
    b.mixer.update(both, 0.1)
    expect(a.sources[0]!.buffer).toBe(b.sources[0]!.buffer)
    a.mixer.dispose()
    expect(b.mixer.active).toBe(true)
    b.mixer.dispose()
  })
})
