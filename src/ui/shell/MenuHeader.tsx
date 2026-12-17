import { FullscreenButton } from '@/ui/platform/FullscreenButton'
import { Link } from 'react-router-dom'

export function MenuHeader({ pathname, gameplay }: { pathname: string; gameplay: boolean }) {
  const home = pathname === '/'
  const playSubmenu = pathname.startsWith('/play/')
  return (
    <header className="game-menu-header">
      {!home && (
        <Link
          to={gameplay || playSubmenu ? '/play' : '/'}
          data-menu-back
          className="game-back-link"
        >
          <span aria-hidden="true">‹</span>{' '}
          {gameplay ? 'Exit to Play' : playSubmenu ? 'Back to Play' : 'Main menu'}
        </Link>
      )}
      <span className="game-header-mark" aria-hidden="true">
        AIR<span>DOJO</span>
      </span>
      {home && <span className="game-header-status">Work in progress</span>}
      {!home && <FullscreenButton />}
      {gameplay && (
        <Link to="/" className="game-back-link">
          Exit to main menu
        </Link>
      )}
    </header>
  )
}
