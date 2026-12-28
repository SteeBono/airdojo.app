import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter } from 'react-router-dom'
import { RecoveryScreen } from '@/recovery/RecoveryScreen'
import { RouteRecovery } from '@/recovery/RouteRecovery'
import { GameLayout } from '@/ui/shell/GameLayout'
import { HomePage } from '@/pages/Home/HomePage'
import { LoadingScreen } from '@/startup/LoadingScreen'

const PlayPage = lazy(() =>
  import('@/pages/Play/PlayPage').then((module) => ({ default: module.PlayPage })),
)
const ArenaPage = lazy(() =>
  import('@/pages/Play/ArenaPage').then((module) => ({ default: module.ArenaPage })),
)
const RingsPage = lazy(() =>
  import('@/pages/Play/RingsPage').then((module) => ({ default: module.RingsPage })),
)
const GaragePage = lazy(() =>
  import('@/pages/Garage/GaragePage').then((module) => ({ default: module.GaragePage })),
)
const CreditsPage = lazy(() =>
  import('@/pages/Credits/CreditsPage').then((module) => ({ default: module.CreditsPage })),
)
const LearnPage = lazy(() =>
  import('@/pages/Learn/LearnPage').then((module) => ({ default: module.LearnPage })),
)
const PracticeRoute = lazy(() =>
  import('@/pages/Practice/PracticeRoute').then((module) => ({ default: module.PracticeRoute })),
)
const ProgressPage = lazy(() =>
  import('@/pages/Progress/ProgressPage').then((module) => ({ default: module.ProgressPage })),
)
const SettingsPage = lazy(() =>
  import('@/pages/Settings/SettingsPage').then((module) => ({ default: module.SettingsPage })),
)
const DevRoute = lazy(() =>
  import('@/pages/Dev/DevRoute').then((module) => ({ default: module.DevRoute })),
)

// Keep the app shell and its input/audio subscriptions mounted during chunk loading.
function screen(title: string, children: ReactNode) {
  return (
    <Suspense key={title} fallback={<LoadingScreen title={title} detail="Loading game modules." />}>
      {children}
    </Suspense>
  )
}

export const router = createBrowserRouter([
  { path: '/recovery', element: <RecoveryScreen />, errorElement: <RouteRecovery /> },
  {
    path: '/',
    element: <GameLayout />,
    errorElement: <RouteRecovery />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'play', element: screen('Opening Play', <PlayPage />) },
      { path: 'play/arena', element: screen('Loading arena', <ArenaPage />) },
      { path: 'play/rings', element: screen('Loading maps', <RingsPage />) },
      { path: 'garage', element: screen('Opening Garage', <GaragePage />) },
      { path: 'credits', element: screen('Opening Credits', <CreditsPage />) },
      { path: 'learn', element: screen('Opening Learn', <LearnPage />) },
      { path: 'practice', element: screen('Loading training', <PracticeRoute />) },
      { path: 'progress', element: screen('Loading progress', <ProgressPage />) },
      { path: 'settings', element: screen('Opening Settings', <SettingsPage />) },
      { path: 'dev', element: screen('Loading development scene', <DevRoute />) },
    ],
  },
])
