import { create } from 'zustand'

export type GraphicsStatus =
  'unchecked' | 'hardware-likely' | 'software' | 'unknown' | 'unavailable'
export interface GraphicsDiagnostics {
  status: GraphicsStatus
  renderer: string
}

export function classifyRenderer(renderer: string): GraphicsStatus {
  if (/swiftshader|llvmpipe|softpipe|swrast|software|basic render|\bwarp\b/i.test(renderer))
    return 'software'
  if (/nvidia|geforce|radeon|amd|intel|iris|apple|adreno|mali|powervr|arc graphics/i.test(renderer))
    return 'hardware-likely'
  return 'unknown'
}

/** Inspect the actual gameplay context; never allocate a second context for a diagnostic. */
export function readGraphicsDiagnostics(gl: WebGL2RenderingContext): GraphicsDiagnostics {
  try {
    const extension = gl.getExtension('WEBGL_debug_renderer_info')
    const value: unknown = gl.getParameter(extension?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
    const renderer = typeof value === 'string' ? value : ''
    return { status: classifyRenderer(renderer), renderer }
  } catch {
    return { status: 'unknown', renderer: '' }
  }
}

export const GRAPHICS_STATUS_LABELS: Record<GraphicsStatus, string> = {
  unchecked: 'Not checked yet',
  'hardware-likely': 'Hardware renderer detected',
  software: 'Software rendering detected',
  unknown: 'Renderer not identifiable',
  unavailable: 'WebGL unavailable',
}

export const useGraphicsDiagnostics = create<
  GraphicsDiagnostics & { setDiagnostics: (value: GraphicsDiagnostics) => void }
>()((set) => ({
  status: 'unchecked',
  renderer: '',
  setDiagnostics: (value) => set(value),
}))
