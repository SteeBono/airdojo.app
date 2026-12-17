import { useState } from 'react'
import { setFullscreen, useFullscreen } from './useFullscreen'
import { GameButton } from '@/ui/components/GameButton'

/** Fullscreen belongs to the document, not a scene: navigation keeps it active. */
export function FullscreenButton() {
  const active = useFullscreen()
  const [message, setMessage] = useState('')
  if (!document.fullscreenEnabled || !document.documentElement.requestFullscreen) return null

  const toggle = async () => {
    setMessage('')
    try {
      await setFullscreen(!active)
    } catch {
      setMessage('Fullscreen is unavailable. Try clicking this button or use F11 in your browser.')
    }
  }

  return (
    <div className="game-platform-action">
      <GameButton aria-pressed={active} onClick={() => void toggle()}>
        <span aria-hidden="true">{active ? '↙' : '⛶'}</span>{' '}
        {active ? 'Exit fullscreen' : 'Fullscreen'}
      </GameButton>
      {message && (
        <p className="game-platform-message" role="status">
          {message}
        </p>
      )}
    </div>
  )
}
