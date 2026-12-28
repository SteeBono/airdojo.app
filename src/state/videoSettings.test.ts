// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_VIDEO_SETTINGS,
  normalizeVideoSettings,
  resolveRenderDpr,
  resolveBaseDpr,
  adaptiveTargetFps,
} from './videoSettings'

describe('video settings', () => {
  it('starts without an FPS counter and respects an explicit opt-in', () => {
    expect(normalizeVideoSettings({}).showFps).toBe(false)
    expect(normalizeVideoSettings({ showFps: true }).showFps).toBe(true)
  })
  it('preserves valid values and backfills missing values', () => {
    expect(normalizeVideoSettings({ fpsLimit: 120, showFps: false })).toEqual({
      ...DEFAULT_VIDEO_SETTINGS,
      fpsLimit: 120,
      showFps: false,
    })
    expect(normalizeVideoSettings(undefined)).toEqual(DEFAULT_VIDEO_SETTINGS)
  })
  it('rejects invalid stored settings', () => {
    expect(normalizeVideoSettings({ fpsLimit: -1, renderScale: '200', showFps: 0 })).toEqual(
      DEFAULT_VIDEO_SETTINGS,
    )
    expect(normalizeVideoSettings({ fpsLimit: Infinity, renderScale: NaN })).toEqual(
      DEFAULT_VIDEO_SETTINGS,
    )
  })
  it('accepts only explicit boolean opt-ins and keeps saved choices', () => {
    expect(normalizeVideoSettings({ ultraLight: true, adaptiveResolution: true })).toEqual({
      ...DEFAULT_VIDEO_SETTINGS,
      ultraLight: true,
      adaptiveResolution: true,
    })
    expect(normalizeVideoSettings({ ultraLight: 'true', adaptiveResolution: 1 })).toEqual(
      DEFAULT_VIDEO_SETTINGS,
    )
  })
  it('keeps auto DPR at 1 in ultra-light and honors explicit render scale', () => {
    expect(resolveRenderDpr('auto', [1, 2], true)).toBe(1)
    expect(resolveRenderDpr(150, [1, 2], true)).toBe(1.5)
    expect(resolveBaseDpr([1, 2], 3)).toBe(2)
    expect(resolveBaseDpr([1, 2], 1.5)).toBe(1.5)
    expect(resolveBaseDpr(0.75, 2)).toBe(0.75)
    expect(adaptiveTargetFps(0)).toBe(60)
    expect(adaptiveTargetFps(30)).toBe(30)
    expect(adaptiveTargetFps(240)).toBe(60)
  })
  it('retains the previous automatic DPR policy and permits lower-resolution rendering', () => {
    expect(resolveRenderDpr('auto', [1, 2])).toEqual([1, 2])
    expect(resolveRenderDpr(50, [1, 2])).toBe(0.5)
    expect(resolveRenderDpr(75, 1)).toBe(0.75)
    expect(resolveRenderDpr(100, 2)).toBe(1)
    expect(resolveRenderDpr(200, 1)).toBe(2)
  })
})
