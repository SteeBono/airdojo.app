import { GRAPHICS_STATUS_LABELS, useGraphicsDiagnostics } from './graphicsDiagnostics'
import { useRef, useState } from 'react'
import { GraphicsInitializationError, isGraphicsInitializationError } from './graphicsRecovery'
import { resetLocalData, resetSettingsOnly, type ResetFailure } from './resetLocalData'

interface RecoveryScreenProps {
  failed?: boolean
  error?: unknown
}

function restartFromHome(): void {
  window.location.replace('/')
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function RecoveryScreen({ failed = false, error }: RecoveryScreenProps) {
  const graphicsStatus = useGraphicsDiagnostics((s) => s.status)
  const graphicsRenderer = useGraphicsDiagnostics((s) => s.renderer)
  const graphicsFailure = isGraphicsInitializationError(error)
  const diagnostics = error instanceof GraphicsInitializationError ? error.diagnostics : ''
  const detail = error instanceof Error ? error.message : ''
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [failures, setFailures] = useState<ResetFailure[]>([])
  const busy = useRef(false)

  const title = graphicsFailure
    ? 'Graphics initialization failed'
    : failed
      ? 'Something went wrong'
      : 'Recovery & reset data'

  const description = graphicsFailure
    ? 'AirDojo could not create a WebGL 2.0 context with the available graphics settings.'
    : failed
      ? 'AirDojo could not load correctly. Retry, restore the default settings or start with fresh local data.'
      : 'Restore your game settings or remove local data to troubleshoot loading issues.'

  function restoreSettings(): void {
    try {
      resetSettingsOnly()
      restartFromHome()
    } catch (error) {
      setFailures([{ area: 'Settings', message: describeError(error) }])
    }
  }

  async function resetAll(): Promise<void> {
    if (busy.current) return

    if (!navigator.onLine) {
      setFailures([
        {
          area: 'Offline data',
          message:
            'Connect to the internet before resetting all data so AirDojo can be downloaded again.',
        },
      ])
      return
    }

    busy.current = true
    setResetting(true)
    setFailures([])

    try {
      const result = await resetLocalData()
      if (result.length === 0) {
        restartFromHome()
        return
      }

      setFailures(result)
    } catch (error) {
      setFailures([{ area: 'Local data', message: describeError(error) }])
    } finally {
      busy.current = false
      setResetting(false)
      setConfirmReset(false)
    }
  }

  return (
    <main className="fixed inset-0 overflow-y-auto bg-slate-950 text-slate-100">
      <div className="flex min-h-full items-center justify-center p-5 sm:p-10">
        <section
          className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
          aria-labelledby="recovery-title"
        >
          <header className="border-b border-slate-700 px-6 py-5 sm:px-8">
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-sky-400">
              AirDojo / System recovery
            </p>
            <h1 id="recovery-title" className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{description}</p>
          </header>

          <div className="space-y-5 px-6 py-6 sm:px-8">
            {graphicsFailure && (
              <div className="rounded-xl border border-amber-400/30 bg-amber-950/25 p-4 text-sm">
                <div className="flex flex-wrap justify-between gap-2 font-medium">
                  <span>WebGL 2.0 context</span>
                  <span className="text-amber-300">Unavailable</span>
                </div>
                <p className="mt-2 text-slate-300">
                  Enable graphics acceleration in your browser, restart it and check your graphics
                  drivers. A data reset cannot repair a disabled GPU.
                </p>
              </div>
            )}

            {!graphicsFailure && graphicsStatus !== 'unchecked' && (
              <div className="rounded-xl border border-slate-700 p-3 text-sm">
                <strong>{GRAPHICS_STATUS_LABELS[graphicsStatus]}</strong>
                {graphicsRenderer && (
                  <p className="mt-1 break-all text-xs text-slate-400">{graphicsRenderer}</p>
                )}
                {graphicsStatus === 'software' && (
                  <p className="mt-2 text-amber-300">
                    Enable graphics acceleration or lower render resolution in Video settings.
                  </p>
                )}
              </div>
            )}

            {(detail || diagnostics) && (
              <details className="rounded-xl border border-slate-700 bg-slate-950/50 p-3 text-sm text-slate-300">
                <summary className="cursor-pointer font-medium">Technical details</summary>
                <pre className="mt-3 max-h-40 overflow-auto whitespace-pre-wrap break-all text-xs">
                  {[detail, diagnostics].filter(Boolean).join('\n')}
                </pre>
              </details>
            )}

            <div className="grid gap-2">
              <button
                data-pad-primary
                type="button"
                disabled={resetting}
                onClick={() => (failed ? window.location.reload() : restartFromHome())}
                className="rounded-lg bg-sky-400 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-sky-300 disabled:opacity-50"
              >
                {failed ? 'Retry initialization' : 'Return to AirDojo'}
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={restoreSettings}
                className="rounded-lg border border-slate-600 px-4 py-3 text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
              >
                Reset settings only
              </button>
              <p className="text-xs text-slate-400">
                Restores controls, camera, vehicle and graphics defaults. Keeps training progress.
              </p>
            </div>

            <div className="border-t border-slate-700 pt-5">
              <h2 className="text-sm font-bold text-slate-100">Start fresh</h2>
              <p className="mt-1 text-sm text-slate-300">
                Permanently removes local settings, saved training progress and accessible AirDojo
                site data. Close other AirDojo tabs before continuing.
              </p>

              {!confirmReset ? (
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => setConfirmReset(true)}
                  className="mt-3 w-full rounded-lg border border-red-400/50 px-4 py-3 text-sm font-bold text-red-300 hover:bg-red-950/40 disabled:opacity-50"
                >
                  Reset all local data
                </button>
              ) : (
                <div className="mt-3 space-y-3 rounded-lg border border-red-400/40 bg-red-950/25 p-3">
                  <p className="text-sm font-medium text-red-200">
                    This cannot be undone. Continue?
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      data-pad-cancel
                      type="button"
                      disabled={resetting}
                      onClick={() => setConfirmReset(false)}
                      className="rounded-lg border border-slate-600 px-3 py-2 text-sm hover:bg-slate-800 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={() => void resetAll()}
                      className="rounded-lg bg-red-600 px-3 py-2 text-sm font-bold text-white hover:bg-red-500 disabled:opacity-50"
                    >
                      {resetting ? 'Resetting…' : 'Erase & restart'}
                    </button>
                  </div>
                </div>
              )}

              <p className="mt-3 text-xs leading-relaxed text-slate-400">
                Browsers do not allow JavaScript to clear the HTTP cache or HttpOnly cookies. For a
                deeper reset, clear site data in browser settings and hard refresh (Ctrl+F5 /
                Cmd+Shift+R).
              </p>
            </div>

            {failures.length > 0 && (
              <div
                role="alert"
                className="rounded-lg border border-amber-400/40 p-3 text-sm text-amber-200"
              >
                <p className="font-bold">
                  Reset incomplete. Some data may already have been removed.
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {failures.map(({ area, message }) => (
                    <li key={area}>
                      {area}: {message}
                    </li>
                  ))}
                </ul>
                <p className="mt-2">
                  Close other tabs, retry or clear site data from your browser.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}
