import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { FullscreenButton } from '@/ui/platform/FullscreenButton'
import { MenuFooter } from '@/ui/shell/MenuFooter'
import { SimulationSpeedControl } from './SimulationSpeedControl'

interface SessionPauseMenuProps {
  modeLabel: string
  resumeBlocked: boolean
  restartLabel: string
  onResume: () => void
  onRestart: () => void
  onSettings: () => void
  children: ReactNode
}

/** DOM-only overlay. The caller owns the session and its mode-specific controls. */
export function SessionPauseMenu({
  modeLabel,
  resumeBlocked,
  restartLabel,
  onResume,
  onRestart,
  onSettings,
  children,
}: SessionPauseMenuProps) {
  return (
    <section className="game-pause-overlay" data-menu-spatial data-pause-root data-menu-sound-scope>
      <div className="game-pause-content">
        <div className="game-pause-main" data-pad-scroll>
          <p className="game-eyebrow">TRAINING / {modeLabel}</p>
          <h2 className="game-screen-title">Game paused</h2>
          <div className="game-pause-actions">
            <button
              type="button"
              data-pad-resume
              className="game-choice game-pause-resume"
              disabled={resumeBlocked}
              onClick={onResume}
            >
              <strong>{resumeBlocked ? 'Preparing training…' : 'Resume'}</strong>
            </button>
            <button
              type="button"
              className="game-choice"
              disabled={resumeBlocked}
              onClick={onRestart}
            >
              <strong>{restartLabel}</strong>
            </button>
            <button type="button" className="game-choice" onClick={onSettings}>
              <strong>Settings</strong>
            </button>
            <Link className="game-choice" to="/play">
              <strong>Change mode</strong>
            </Link>
            <Link className="game-choice" to="/">
              <strong>Exit to main menu</strong>
            </Link>
          </div>
          <div className="game-platform-actions">
            <FullscreenButton />
          </div>
          <p className="game-pause-note">Resume your current session or change training options.</p>
        </div>
        <div className="game-pause-options game-dark-controls" data-pad-options data-pad-scroll>
          <p className="game-eyebrow">SESSION CONFIGURATION</p>
          <h2 className="game-pause-panel-title">{modeLabel}</h2>
          <p className="game-settings-help">Adjust the current training session.</p>
          <SimulationSpeedControl />
          <div className="my-4 border-t border-neutral-200" />
          {children}
        </div>
      </div>
      <MenuFooter paused home={false} spatial />
    </section>
  )
}
