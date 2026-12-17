import { useRouteError } from 'react-router-dom'
import { RecoveryScreen } from './RecoveryScreen'

export function RouteRecovery() {
  return <RecoveryScreen failed error={useRouteError()} />
}
