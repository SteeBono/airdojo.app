/** A cancellable observer of the actual renderer's shader compilation.
 * GPU work itself cannot be cancelled; obsolete completions must not unlock a new scene. */
export function scheduleShaderWarmup(
  compile: () => Promise<unknown>,
  onFinished: (error?: unknown) => void,
  timeoutMs = 15_000,
): () => void {
  let cancelled = false
  let finished = false
  let frame = 0

  function finish(error?: unknown) {
    if (cancelled || finished) return
    finished = true
    window.clearTimeout(timeout)
    cancelAnimationFrame(frame)
    onFinished(error)
  }

  const timeout = window.setTimeout(() => finish(new Error('Shader warmup timed out')), timeoutMs)
  // Give the loading overlay and material/environment layout effects time to commit.
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      if (cancelled || finished) return
      try {
        void compile().then(
          () => finish(),
          (error: unknown) => finish(error),
        )
      } catch (error) {
        finish(error)
      }
    })
  })

  return () => {
    cancelled = true
    cancelAnimationFrame(frame)
    window.clearTimeout(timeout)
  }
}
