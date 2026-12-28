import { GameScreen } from '@/ui/shell/GameScreen'
import { GameMenuLink } from '@/ui/components/GameMenuLink'

// Preserve Practice's existing deep-link contract. No simulation mounts here.
const MODES = [
  {
    to: '/play/arena',
    title: 'Arena',
    description: 'Free Play, kickoff, shooting, passing and saves',
  },
  {
    to: '/play/rings',
    title: 'Rings Maps',
    description: 'Navigate aerial courses and checkpoints',
  },
  {
    to: '/practice?mode=air-roll',
    title: 'Air Roll',
    description: 'Train directional air roll and orientation',
  },
  {
    to: '/practice?mode=spatial',
    title: 'Spatial Movement',
    description: 'Reach targets in three-dimensional space',
  },
  {
    to: '/practice?mode=dodge',
    title: 'Dodge Direction',
    description: 'Improve directional dodge accuracy',
  },
  {
    to: '/practice?mode=flip&exercise=half-flip',
    title: 'Half Flip',
    description: 'Recover and change direction',
  },
  {
    to: '/practice?mode=flip&exercise=speed-flip',
    title: 'Speed Flip',
    description: 'Practise fast movement and flip cancels',
  },
  {
    to: '/practice?mode=flip&exercise=diagonal-flip',
    title: 'Diagonal Flip',
    description: 'Refine diagonal flip mechanics',
  },
] as const

export function PlayPage() {
  return (
    <GameScreen
      eyebrow="Main menu / Play"
      title="Select training"
      description="Choose a mode. Your training options will be available before you resume."
    >
      <nav className="game-mode-grid" data-menu-spatial aria-label="Training modes">
        {MODES.map((mode, index) => (
          <GameMenuLink
            key={mode.to}
            {...mode}
            primary={index === 0}
            index={String(index + 1).padStart(2, '0')}
          />
        ))}
      </nav>
    </GameScreen>
  )
}
