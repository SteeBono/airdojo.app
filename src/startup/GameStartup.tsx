import { useEffect, useState, type ReactNode } from 'react'
import { prepareRuntimeAssets } from '@/assets/assetResolver'
import { prepareOfflineAssets, type DownloadProgress } from './offlineAssets'
import { protectOfflineStorage } from './persistentStorage'
import { LoadingScreen } from './LoadingScreen'

type StartupState =
  | { phase: 'download'; progress: DownloadProgress }
  | { phase: 'pack' }
  | { phase: 'error'; message: string }
  | { phase: 'ready' }

/** Download and verify the full offline distribution before mounting the router.
 * Do not import gameplay modules here: preparing bytes is not executing them. */
export function GameStartup({ children }: { children: ReactNode }) {
  const [state, setState] = useState<StartupState>({
    phase: 'download',
    progress: { downloaded: 0, total: 0 },
  })
  const [onlineAttempt, setOnlineAttempt] = useState(0)

  useEffect(() => {
    if (!import.meta.env.PROD) return
    let current = true
    const offline = onlineAttempt === 0
    const preparation = offline
      ? prepareOfflineAssets((progress) => {
          if (current) setState({ phase: 'download', progress })
        }).then(() => {
          if (current) setState({ phase: 'pack' })
          return prepareRuntimeAssets()
        })
      : prepareRuntimeAssets(true)
    void preparation.then(
      () => {
        if (!current) return
        setState({ phase: 'ready' })
        if (offline) {
          void protectOfflineStorage().then((status) =>
            console.info('[AirDojo] Persistent storage:', status),
          )
        }
      },
      (error: unknown) => {
        if (current) {
          setState({
            phase: 'error',
            message: error instanceof Error ? error.message : String(error),
          })
        }
      },
    )
    return () => {
      current = false
    }
  }, [onlineAttempt])

  if (!import.meta.env.PROD || state.phase === 'ready') return children
  if (state.phase === 'error') {
    return (
      <LoadingScreen title="Startup incomplete" detail={state.message}>
        <div className="grid gap-3">
          <button
            type="button"
            className="rounded-lg bg-sky-400 p-3 font-semibold text-slate-950"
            onClick={() => window.location.reload()}
          >
            Retry startup
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-600 p-3 font-semibold"
            onClick={() => {
              setState({ phase: 'pack' })
              setOnlineAttempt((value) => value + 1)
            }}
          >
            Continue online
          </button>
          <a href="/recovery" className="text-center text-sm text-sky-300 underline">
            Open recovery
          </a>
        </div>
        <p className="text-xs text-slate-400">
          Online mode still requires a valid game asset pack and may need a connection during
          gameplay.
        </p>
      </LoadingScreen>
    )
  }
  if (state.phase === 'pack') {
    return <LoadingScreen title="Opening asset pack" detail="Preparing the game asset index." />
  }
  return (
    <LoadingScreen
      title="Preparing AirDojo"
      detail="Downloading and verifying game assets. Completed downloads are saved on this device."
      progress={state.progress}
    />
  )
}
