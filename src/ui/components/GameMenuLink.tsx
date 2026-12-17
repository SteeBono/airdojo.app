import { Link } from 'react-router-dom'

interface GameMenuLinkProps {
  to: string
  title: string
  description: string
  primary?: boolean
  index?: string
}

/** Native links retain keyboard accessibility, browser history and direct URLs. */
export function GameMenuLink({ to, title, description, primary, index }: GameMenuLinkProps) {
  return (
    <Link
      to={to}
      className="game-menu-link"
      data-pad-primary={primary ? '' : undefined}
      aria-label={title}
    >
      {index && (
        <span className="game-menu-index" aria-hidden="true">
          {index}
        </span>
      )}
      <span className="game-menu-copy">
        <span className="game-menu-title">{title}</span>
        <span className="game-menu-description">{description}</span>
      </span>
      <span className="game-menu-chevron" aria-hidden="true">
        ›
      </span>
    </Link>
  )
}
