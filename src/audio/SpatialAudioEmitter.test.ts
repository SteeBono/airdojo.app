import { describe, expect, it, vi } from 'vitest'
import { SpatialAudioEmitter } from './SpatialAudioEmitter'
import { SPATIAL_AUDIO_SETTINGS } from './SpatialAudioSettings'
import { SpatialListenerOwnership } from './SpatialListenerOwnership'
import { updateListenerPose } from './SpatialListenerPose'

function param() {
  const p = {
    value: 0,
    setTargetAtTime: vi.fn((v: number, _time: number, _tau: number) => {
      p.value = v
    }),
    setValueAtTime: vi.fn((v: number, _time: number) => {
      p.value = v
    }),
    cancelScheduledValues: vi.fn(),
  }
  return p
}
function node() {
  return { connect: vi.fn(), disconnect: vi.fn() }
}
function fixture() {
  const input = node()
  const panner = {
    ...node(),
    positionX: param(),
    positionY: param(),
    positionZ: param(),
  }
  const gains = Array.from({ length: 2 }, () => ({ ...node(), gain: param() }))
  const ctx = {
    currentTime: 2,
    destination: node(),
    createPanner: () => panner,
    createGain: vi.fn().mockReturnValueOnce(gains[0]).mockReturnValueOnce(gains[1]),
  }
  const emitter = new SpatialAudioEmitter(
    ctx as unknown as AudioContext,
    input as unknown as AudioNode,
  )
  return {
    emitter,
    panner,
    input,
    ctx,
    spatial: gains[0]!,
    local: gains[1]!,
  }
}

describe('SpatialAudioEmitter', () => {
  it('creates exactly one panner, gates invalid positions and snaps on respawn', () => {
    const { emitter, panner, spatial, local } = fixture()
    expect(spatial.gain.value).toBe(0)
    expect(local.gain.value).toBe(0)
    expect(panner).toMatchObject({
      panningModel: 'HRTF',
      distanceModel: 'inverse',
      refDistance: 6,
      rolloffFactor: 1.5,
    })
    emitter.updatePosition({ x: 1, y: 2, z: 3 })
    expect(panner.positionX.setValueAtTime).toHaveBeenCalledWith(1, 2)
    expect(spatial.gain.value).toBe(1)
    emitter.updatePosition({ x: 4, y: 5, z: 6 })
    expect(panner.positionX.setTargetAtTime).toHaveBeenCalledWith(
      4,
      2,
      SPATIAL_AUDIO_SETTINGS.smoothingSeconds,
    )
    emitter.updatePosition({ x: 100, y: 0, z: 0 }, true)
    expect(panner.positionX.setValueAtTime).toHaveBeenLastCalledWith(100, 2)
    emitter.updatePosition({ x: NaN, y: 0, z: 0 })
    expect(spatial.gain.value).toBe(0)
    emitter.dispose()
  })
  it('fades distant vehicles to silence, follows listener movement and preserves focus', () => {
    const { emitter, ctx, spatial, local } = fixture()
    emitter.updatePosition({ x: 60, y: 0, z: 0 })
    expect(spatial.gain.value).toBe(1)
    emitter.updatePosition({ x: 80, y: 0, z: 0 })
    expect(spatial.gain.value).toBeCloseTo(0.5)
    emitter.updatePosition({ x: 100, y: 0, z: 0 })
    expect(spatial.gain.value).toBe(0)
    emitter.setFocused(true)
    expect(local.gain.value).toBe(1)
    emitter.setFocused(false)
    expect(spatial.gain.value).toBe(0)
    const listener = {
      positionX: param(),
      positionY: param(),
      positionZ: param(),
      forwardX: param(),
      forwardY: param(),
      forwardZ: param(),
      upX: param(),
      upY: param(),
      upZ: param(),
    }
    Object.assign(ctx, { listener })
    updateListenerPose(
      ctx as unknown as AudioContext,
      { x: 50, y: 0, z: 0 },
      { x: 0, y: 0, z: -1 },
      { x: 0, y: 1, z: 0 },
    )
    emitter.updatePosition({ x: 100, y: 0, z: 0 })
    expect(spatial.gain.value).toBe(1)
  })
  it('crossfades focus without creating nodes and disconnects once', () => {
    const { emitter, input, panner, ctx, spatial, local } = fixture()
    emitter.setFocused(true)
    emitter.updatePosition({ x: 0, y: 0, z: 0 })
    expect(local.gain.value).toBe(1)
    expect(spatial.gain.value).toBe(0)
    emitter.setFocused(false)
    expect(local.gain.value).toBe(0)
    expect(spatial.gain.value).toBe(1)
    emitter.invalidate()
    expect(spatial.gain.value).toBe(0)
    emitter.dispose()
    emitter.dispose()
    expect(ctx.createGain).toHaveBeenCalledTimes(2)
    expect(input.disconnect).toHaveBeenCalledTimes(2)
    expect(panner.disconnect).toHaveBeenCalledTimes(1)
    expect(local.disconnect).toHaveBeenCalledTimes(1)
    expect(spatial.disconnect).toHaveBeenCalledTimes(1)
  })
})

describe('shared spatial listener', () => {
  it('restores previous ownership and ignores stale releases', () => {
    const ownership = new SpatialListenerOwnership()
    const a = ownership.acquire(),
      b = ownership.acquire()
    expect(a.isActive()).toBe(false)
    expect(b.isActive()).toBe(true)
    b.release()
    expect(a.isActive()).toBe(true)
    const c = ownership.acquire()
    b.release()
    a.release()
    expect(c.isActive()).toBe(true)
    c.release()
    expect(c.isActive()).toBe(false)
  })
  it('writes world coordinates and camera axes without creating audio nodes', () => {
    const listener = {
      positionX: param(),
      positionY: param(),
      positionZ: param(),
      forwardX: param(),
      forwardY: param(),
      forwardZ: param(),
      upX: param(),
      upY: param(),
      upZ: param(),
    }
    const ctx = { listener, currentTime: 3 } as unknown as AudioContext
    updateListenerPose(ctx, { x: 2, y: 3, z: 4 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 })
    expect(listener.positionX.value).toBe(2)
    expect(listener.forwardZ.value).toBe(-1)
    expect(listener.upY.value).toBe(1)
    updateListenerPose(ctx, { x: 2, y: 3, z: 4 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 })
    expect(listener.forwardZ.value).toBe(1)
    updateListenerPose(ctx, { x: NaN, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 })
    expect(listener.positionX.value).toBe(2)
  })
})
