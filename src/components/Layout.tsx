import { ControllerMenuHint } from './ControllerMenuHint'
import { gamepadManager } from '@/input/gamepad'
import { useGamepadMenu } from '@/input/gamepadMenu'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { Scene } from '@/three/Scene'
import { Vehicle } from '@/three/Vehicle'
import { TargetIndicator } from '@/three/TargetIndicator'
import { AxesHelpers } from '@/three/AxesHelpers'
import { useSettingsStore } from '@/state/settingsStore'
import { useAmbientSceneStore } from '@/state/ambientSceneStore'
import { useEffect } from 'react'
import { useUIStore } from '@/state/uiStore'
import { GlobalMusic } from '@/audio/GlobalMusic'
import { AudioUnlock } from '@/audio/AudioUnlock'

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/learn', label: 'Learn' },
  { to: '/practice', label: 'Practice' },
  { to: '/progress', label: 'Progress' },
  { to: '/settings', label: 'Settings' },
  { to: '/dev', label: 'Dev' },
] as const

const ROUTES_WITH_OWN_SCENE = ['/practice', '/dev']

/**
 * Full-screen app shell: fixed to the viewport, never scrolls. A 3D scene
 * sits underneath every screen as an ambient background: Practice renders
 * its own full scene (with a chase camera following a moving vehicle) on top
 * instead, so this one is skipped on that route to avoid mounting a second
 * WebGL canvas. Every other page overlays its content directly on top of
 * this one. The nav is the one overlay container every route shares,
 * floating above whatever each page renders beneath it.
 */
export function Layout() {
  const vehicleModel = useSettingsStore((s) => s.vehicleModel)
  const { orientation, cameraPreset, target, showWorldAxes, showLocalAxes } = useAmbientSceneStore()

  const { pathname: rawPathname } = useLocation()
  const pathname = rawPathname.replace(/\/+$/, '') || '/'

  const bindings = useSettingsStore((s) => s.bindings)
  const deadzone = useSettingsStore((s) => s.deadzone)

  const isPauseMenuOpen = useUIStore((s) => s.isPauseMenuOpen)
  const closePauseMenu = useUIStore((s) => s.closePauseMenu)
  const openPauseMenu = useUIStore((s) => s.openPauseMenu)

  const isGameplayRoute = ROUTES_WITH_OWN_SCENE.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  )
  const showAmbientScene = !isGameplayRoute
  const showNavigation = !isGameplayRoute || isPauseMenuOpen

  useGamepadMenu(pathname, isGameplayRoute)

  useEffect(() => {
    gamepadManager.configure(bindings, deadzone)
  }, [bindings, deadzone])

  useEffect(() => {
    gamepadManager.start()
    return gamepadManager.stop
  }, [])

  useEffect(() => {
    if (pathname === '/practice') {
      openPauseMenu()
    } else {
      closePauseMenu()
    }
  }, [pathname, openPauseMenu, closePauseMenu])

  useEffect(() => {
    if (!isGameplayRoute) return

    return useUIStore.getState().initAutoPause()
  }, [isGameplayRoute])

  return (
    <div className="fixed inset-0 overflow-hidden bg-white text-neutral-900">
      <AudioUnlock />
      <GlobalMusic />

      {showAmbientScene && (
        <div className="absolute inset-0">
          <Scene cameraPreset={cameraPreset}>
            <group position={[0, 1, 0]}>
              <Vehicle modelId={vehicleModel} orientation={orientation} />
              {target && <TargetIndicator target={target} anchorPosition={[0, 1.8, 0]} />}
              {(showWorldAxes || showLocalAxes) && (
                <AxesHelpers
                  world={showWorldAxes}
                  orientation={showLocalAxes ? orientation : undefined}
                />
              )}
            </group>
          </Scene>
        </div>
      )}

      {showNavigation && (
        <nav className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center pt-4">
          <div className="pointer-events-auto flex max-w-[calc(100vw-1rem)] items-center gap-1 overflow-x-auto rounded-full border border-neutral-200 bg-white/90 px-2 py-1.5 shadow-lg shadow-neutral-900/5">
            <span className="mr-2 shrink-0 pl-2 text-sm font-semibold tracking-tight">AirDojo</span>

            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={'end' in item ? item.end : false}
                className={({ isActive }) =>
                  `shrink-0 rounded-full px-3 py-1.5 text-sm transition-colors ${
                    isActive ? 'bg-neutral-900 text-white' : 'text-neutral-600 hover:bg-neutral-100'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}

      {/* No pointer-events here: lets mouse drag/scroll reach the ambient scene's
          OrbitControls through any empty space a page leaves uncovered. Each page
          re-enables pointer-events on its own interactive content. */}
      <main className="pointer-events-none absolute inset-0">
        <Outlet />
      </main>
      {showNavigation && <ControllerMenuHint paused={isPauseMenuOpen && isGameplayRoute} />}
    </div>
  )
}
