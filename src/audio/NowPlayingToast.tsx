import { useEffect, useState } from 'react'
import type { MusicTrack } from './MusicPlaylist'

const DISPLAY_MS = 6000
const FADE_MS = 250

export function NowPlayingToast({
  track,
  onDismiss,
}: {
  track: MusicTrack
  onDismiss: () => void
}) {
  const [visible, setVisible] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    if (hovered || dismissed) return
    const timer = window.setTimeout(() => setDismissed(true), DISPLAY_MS)
    return () => window.clearTimeout(timer)
  }, [hovered, dismissed])

  useEffect(() => {
    if (!dismissed) return
    const timer = window.setTimeout(onDismiss, FADE_MS)
    return () => window.clearTimeout(timer)
  }, [dismissed, onDismiss])

  const originalUrl =
    track.originalUrl && /^https?:\/\//i.test(track.originalUrl) ? track.originalUrl : undefined

  return (
    <aside
      aria-label="Now playing"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setHovered(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setHovered(false)
      }}
      className={`fixed right-4 bottom-6 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-white/10 bg-neutral-950/90 p-3 text-white shadow-xl backdrop-blur-md transition-all duration-[250ms] motion-reduce:transition-none ${visible && !dismissed ? 'translate-x-0 opacity-100' : 'pointer-events-none translate-x-4 opacity-0'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold tracking-widest text-neutral-400">
          NOW PLAYING
        </span>
        <button
          type="button"
          aria-label="Dismiss now playing"
          onClick={() => setDismissed(true)}
          className="rounded px-2 text-lg leading-none text-neutral-400 hover:text-white"
        >
          ×
        </button>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white/10">
          {track.artworkUrl ? (
            <img src={track.artworkUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className="h-6 w-6 text-neutral-300"
              aria-hidden="true"
            >
              <path d="M9 18V5l12-2v13M9 9l12-2" />
              <ellipse cx="6" cy="18" rx="3" ry="2" />
              <ellipse cx="18" cy="16" rx="3" ry="2" />
            </svg>
          )}
        </div>
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="truncate text-sm font-semibold" title={track.title}>
            {track.title}
          </p>
          {track.artist && (
            <p className="truncate text-xs text-neutral-400" title={track.artist}>
              {track.artist}
            </p>
          )}
          {originalUrl && (
            <a
              href={originalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-block text-xs text-sky-300 hover:underline"
            >
              Listen to original ↗
            </a>
          )}
        </div>
      </div>
    </aside>
  )
}
