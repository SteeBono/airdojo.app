/** Compatibility entry point for video configuration and rendering policy. */
export {
  FPS_LIMITS,
  RENDER_SCALES,
  DEFAULT_VIDEO_SETTINGS,
  normalizeVideoSettings,
  resolveRenderDpr,
  resolveBaseDpr,
  adaptiveTargetFps,
} from './settings/videoSettings'
export type { FpsLimit, RenderScale, VideoSettings } from './settings/videoSettings'
