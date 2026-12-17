export class GraphicsInitializationError extends Error {
  readonly diagnostics: string

  constructor(diagnostics: string, cause: unknown) {
    super('AirDojo could not initialize WebGL 2.0.', { cause })
    this.name = 'GraphicsInitializationError'
    this.diagnostics = diagnostics
  }
}

export function isGraphicsInitializationError(error: unknown): boolean {
  return (
    error instanceof GraphicsInitializationError ||
    (error instanceof Error &&
      /error creating webgl context|webgl\s*2(?:\.0)?\s*(?:is )?not (?:available|supported)/i.test(
        error.message,
      ))
  )
}

/** Retry only context creation failures, never shader or asset loading errors. */
export function createRendererWithFallback<T>(
  create: (antialias: boolean) => T,
  antialias: boolean,
  diagnostics: () => string,
): T {
  try {
    return create(antialias)
  } catch (error) {
    if (!isGraphicsInitializationError(error)) throw error
    if (!antialias) throw new GraphicsInitializationError(diagnostics(), error)
  }

  try {
    return create(false)
  } catch (error) {
    if (!isGraphicsInitializationError(error)) throw error
    throw new GraphicsInitializationError(diagnostics(), error)
  }
}
