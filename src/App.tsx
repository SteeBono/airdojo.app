import { RouterProvider } from 'react-router-dom'
import { GameStartup } from './startup/GameStartup'
import { router } from './routes'
import { AppRecoveryBoundary } from './recovery/AppRecoveryBoundary'

function App() {
  return (
    <AppRecoveryBoundary>
      {window.location.pathname.replace(/\/+$/, '') === '/recovery' ? (
        <RouterProvider router={router} />
      ) : (
        <GameStartup>
          <RouterProvider router={router} />
        </GameStartup>
      )}
    </AppRecoveryBoundary>
  )
}

export default App
