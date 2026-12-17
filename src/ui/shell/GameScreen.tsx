import type { ReactNode } from 'react'

interface GameScreenProps {
  title: string
  eyebrow: string
  description?: string
  children: ReactNode
}

export function GameScreen({ title, eyebrow, description, children }: GameScreenProps) {
  return (
    <section className="game-screen" data-pad-scroll aria-labelledby="game-screen-title">
      <div className="game-screen-inner">
        <p className="game-eyebrow">{eyebrow}</p>
        <h1 className="game-screen-title" id="game-screen-title">
          {title}
        </h1>
        {description && <p className="game-screen-description">{description}</p>}
        {children}
      </div>
    </section>
  )
}
