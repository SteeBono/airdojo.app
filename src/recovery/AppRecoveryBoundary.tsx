import { Component, type ReactNode } from 'react'
import { RecoveryScreen } from './RecoveryScreen'

interface RecoveryBoundaryProps {
  children: ReactNode
}

interface RecoveryBoundaryState {
  failed: boolean
  error?: unknown
}

/** Last resort for errors outside the router's own error boundary. */
export class AppRecoveryBoundary extends Component<RecoveryBoundaryProps, RecoveryBoundaryState> {
  state: RecoveryBoundaryState = { failed: false }

  static getDerivedStateFromError(error: unknown): RecoveryBoundaryState {
    return { failed: true, error }
  }

  render() {
    return this.state.failed ? (
      <RecoveryScreen failed error={this.state.error} />
    ) : (
      this.props.children
    )
  }
}
