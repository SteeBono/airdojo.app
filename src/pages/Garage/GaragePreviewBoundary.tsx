import { Component, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

/** An unavailable preview must not prevent users from changing their loadout. */
export class GaragePreviewBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children

    return (
      <div className="game-garage-fallback">
        {this.props.fallback}
        <div role="alert" className="game-garage-fallback-message">
          <p>3D preview unavailable. You can still customize your vehicle.</p>
          <button
            type="button"
            className="game-choice"
            onClick={() => this.setState({ failed: false })}
          >
            Retry preview
          </button>
          <Link to="/recovery" className="game-back-link">
            Open recovery
          </Link>
        </div>
      </div>
    )
  }
}
