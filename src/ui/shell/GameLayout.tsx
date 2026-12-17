import { MenuHeader } from './MenuHeader'
import { MenuFooter } from './MenuFooter'
import { gamepadManager } from '@/input/gamepad'
import { useMenuNavigation } from '@/ui/navigation/useMenuNavigation'
import { Outlet, useLocation } from 'react-router-dom'
import { useSettingsStore } from '@/state/settingsStore'
import { useEffect, useRef } from 'react'
import { useGameplayFocus } from '@/input/useGameplayFocus'
import { requestGameplayRelease } from '@/input/gameplayInput'
import { useUIStore } from '@/state/uiStore'
import { GlobalMusic } from '@/audio/GlobalMusic'
import { MenuSounds } from '@/ui/audio/MenuSounds'
import { AudioUnlock } from '@/audio/AudioUnlock'

const ROUTES_WITH_OWN_SCENE = ['/practice', '/dev']

/** Persistent menu shell. Gameplay routes, the Garage and the final Learn demo own their scenes. */
export function GameLayout() {
  const { pathname: rawPathname } = useLocation()
  const pathname = rawPathname.replace(/\/+$/, '') || '/'

  const bindings = useSettingsStore((s) => s.bindings)
  const deadzone = useSettingsStore((s) => s.deadzone)

  const isPauseMenuOpen = useUIStore((s) => s.isPauseMenuOpen)
  const closePauseMenu = useUIStore((s) => s.closePauseMenu)

  const isGameplayRoute = ROUTES_WITH_OWN_SCENE.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  )
  const showNavigation = pathname !== '/practice' && (!isGameplayRoute || isPauseMenuOpen)

  const surface = useRef<HTMLDivElement>(null)
  useGameplayFocus(surface, isGameplayRoute)
  useMenuNavigation(pathname, isGameplayRoute)

  useEffect(() => {
    gamepadManager.configure(bindings, deadzone)
  }, [bindings, deadzone])

  useEffect(() => {
    gamepadManager.start()
    return gamepadManager.stop
  }, [])

  // A new route starts a fresh session. ScenePreparation owns the loading gate;
  // never open the pause menu merely because a training route was entered.
  useEffect(() => {
    requestGameplayRelease()
    closePauseMenu()
    if (isGameplayRoute && document.hidden) useUIStore.getState().openPauseMenu()
  }, [pathname, isGameplayRoute, closePauseMenu])

  useEffect(() => {
    if (!isGameplayRoute) return

    return useUIStore.getState().initAutoPause()
  }, [isGameplayRoute])

  const home = pathname === '/'
  const spatial =
    home ||
    pathname === '/play' ||
    pathname.startsWith('/play/') ||
    pathname === '/garage' ||
    pathname === '/learn' ||
    pathname === '/progress' ||
    pathname === '/credits'
  const darkMenu = spatial || pathname === '/settings'

  return (
    <div ref={surface} className="fixed inset-0 overflow-hidden bg-neutral-100 text-neutral-900">
      <GlobalMusic />
      <AudioUnlock />
      <MenuSounds gameplay={isGameplayRoute} />
      <div
        data-menu-navigation-root
        className={`absolute inset-0 ${darkMenu ? 'game-menu-shell' : ''}`}
      >
        {showNavigation && <MenuHeader pathname={pathname} gameplay={isGameplayRoute} />}
        {/* Legacy routes retain their own interactive surfaces and scene lifecycles. */}
        <main className="pointer-events-none absolute inset-0">
          <Outlet />
        </main>
        {showNavigation && (
          <MenuFooter paused={isPauseMenuOpen && isGameplayRoute} home={home} spatial={spatial} />
        )}
      </div>
    </div>
  )
}
