import type { ReactNode } from 'react'
import type { DownloadProgress } from './offlineAssets'

export function LoadingScreen({
  title,
  detail,
  progress,
  children,
}: {
  title: string
  detail: string
  progress?: DownloadProgress
  children?: ReactNode
}) {
  const percent =
    progress && progress.total > 0 ? Math.floor((progress.downloaded / progress.total) * 100) : 0
  return (
    <div
      data-gameplay-blocked
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950 p-6 text-white"
    >
      <section className="w-full max-w-lg space-y-5" aria-labelledby="loading-title">
        <p className="text-xs font-bold tracking-[0.3em] text-sky-400">AIRDOJO / STARTUP</p>
        <h1 id="loading-title" className="text-4xl font-bold tracking-tight">
          {title}
        </h1>
        <p role="status" className="text-sm leading-relaxed text-slate-300">
          {detail}
        </p>
        {progress && progress.total > 0 ? (
          <>
            <progress
              className="h-2 w-full accent-sky-400"
              aria-label="Game assets downloaded"
              max={progress.total}
              value={progress.downloaded}
            />
            <div className="flex justify-between text-xs tabular-nums text-slate-400">
              <span>
                {(progress.downloaded / 1_000_000).toFixed(1)} /{' '}
                {(progress.total / 1_000_000).toFixed(1)} MB
              </span>
              <span>{percent}%</span>
            </div>
          </>
        ) : (
          !children && (
            <div className="h-1 w-full animate-pulse rounded bg-sky-400/60" aria-hidden="true" />
          )
        )}
        {children}
      </section>
    </div>
  )
}
