export const FPS_LIMITS = [0, 30, 60, 90, 120, 144, 165, 240] as const
export type FpsLimit = (typeof FPS_LIMITS)[number]

export const RENDER_SCALES = ['auto', 50, 75, 100, 150, 200] as const
export type RenderScale = (typeof RENDER_SCALES)[number]

export interface VideoSettings {
  fpsLimit: FpsLimit
  renderScale: RenderScale
  showFps: boolean
  ultraLight: boolean
  adaptiveResolution: boolean
}

export const DEFAULT_VIDEO_SETTINGS: VideoSettings = {
  fpsLimit: 0,
  renderScale: 'auto',
  showFps: false,
  ultraLight: false,
  adaptiveResolution: false,
}

export function normalizeVideoSettings(value: unknown): VideoSettings {
  const saved = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return {
    fpsLimit:
      FPS_LIMITS.find((limit) => limit === saved.fpsLimit) ?? DEFAULT_VIDEO_SETTINGS.fpsLimit,
    renderScale:
      RENDER_SCALES.find((scale) => scale === saved.renderScale) ??
      DEFAULT_VIDEO_SETTINGS.renderScale,
    showFps: typeof saved.showFps === 'boolean' ? saved.showFps : DEFAULT_VIDEO_SETTINGS.showFps,
    ultraLight: saved.ultraLight === true,
    adaptiveResolution: saved.adaptiveResolution === true,
  }
}

/** Manual resolution is relative to CSS pixels, independent of screen DPR. */
export function resolveRenderDpr(
  scale: RenderScale,
  automatic: number | [number, number],
  ultraLight = false,
): number | [number, number] {
  return scale === 'auto' ? (ultraLight ? 1 : automatic) : scale / 100
}

/** Resolve the R3F DPR range to a numeric ceiling before adaptive scaling. */
export function resolveBaseDpr(dpr: number | [number, number], deviceDpr: number): number {
  return typeof dpr === 'number' ? dpr : Math.min(dpr[1], Math.max(dpr[0], deviceDpr))
}

export function adaptiveTargetFps(limit: FpsLimit): number {
  return limit === 0 ? 60 : Math.min(60, limit)
}
