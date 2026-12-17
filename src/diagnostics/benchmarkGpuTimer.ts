import type { BenchmarkProbe } from './benchmarkProbe'

type Extension = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }
type Pending = { query: WebGLQuery; receive: NonNullable<BenchmarkProbe['onGpu']> }

/** Asynchronous GPU elapsed queries. Never waits for a query result or calls gl.finish(). */
export class BenchmarkGpuTimer {
  private readonly gl: WebGL2RenderingContext
  private readonly ext: Extension | null
  private pending: Pending[] = []
  private active: Pending | null = null

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Extension | null
  }

  begin(probe: BenchmarkProbe): void {
    const { gl, ext } = this
    if (!ext) {
      probe.onGpuStatus?.('unsupported')
      return
    }
    if (gl.isContextLost()) {
      this.dispose()
      return
    }
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      this.dispose()
      probe.onGpuStatus?.('disjoint')
      return
    }
    const remaining: Pending[] = []
    for (const item of this.pending) {
      if (gl.getQueryParameter(item.query, gl.QUERY_RESULT_AVAILABLE)) {
        const elapsed = Number(gl.getQueryParameter(item.query, gl.QUERY_RESULT)) / 1e6
        gl.deleteQuery(item.query)
        if (item.receive === probe.onGpu && Number.isFinite(elapsed) && elapsed >= 0)
          item.receive(elapsed)
      } else remaining.push(item)
    }
    this.pending = remaining
    if (!probe.onGpu) return
    probe.onGpuStatus?.('supported')
    if (this.active || gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) {
      probe.onGpuStatus?.('busy')
      return
    }
    if (this.pending.length >= 12) {
      probe.onGpuStatus?.('dropped')
      return
    }
    const query = gl.createQuery()
    if (!query) {
      probe.onGpuStatus?.('dropped')
      return
    }
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
    this.active = { query, receive: probe.onGpu }
  }

  end(): void {
    if (!this.ext || !this.active) return
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT)
    this.pending.push(this.active)
    this.active = null
  }

  dispose(): void {
    if (this.active) {
      if (!this.gl.isContextLost() && this.ext) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT)
      this.gl.deleteQuery(this.active.query)
      this.active = null
    }
    for (const item of this.pending) this.gl.deleteQuery(item.query)
    this.pending = []
  }
}
