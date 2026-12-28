import { GameScreen } from '@/ui/shell/GameScreen'
import { GameMenuLink } from '@/ui/components/GameMenuLink'
import { ARENA_DRILLS } from '@/physics/arenaDrills'
import './arenaMenu.css'

const sessions = [
  {
    to: '/practice?mode=arena',
    title: 'Free Play',
    description: 'Explore the arena with full ball controls.',
  },
  {
    to: '/practice?mode=kickoff',
    title: 'Kickoff',
    description: 'Time your first touch from six starting positions.',
  },
]
const groups = ['Defence', 'Finishing', 'Wall play & passing'] as const
const sections = [
  { heading: 'Training', links: sessions },
  ...groups.map((heading) => ({
    heading,
    links: ARENA_DRILLS.filter((drill) => drill.group === heading).map(
      ({ id, title, description }) => ({
        to: '/practice?mode=arena&drill=' + id,
        title,
        description,
      }),
    ),
  })),
]

export function ArenaPage() {
  return (
    <GameScreen
      eyebrow="Play / Arena"
      title="Arena"
      description="Choose a session or practise shots from Easy to Expert. Use Wide in the shot list for sharper angles."
    >
      <nav className="arena-menu" data-menu-spatial aria-label="Arena training">
        {sections.map(({ heading, links }) => (
          <section key={heading} className={links.length <= 2 ? 'arena-pair' : undefined}>
            <h2 className="game-eyebrow">{heading}</h2>
            <div className="game-mode-grid">
              {links.map((link) => (
                <GameMenuLink key={link.to} {...link} primary={link === sessions[0]} />
              ))}
            </div>
          </section>
        ))}
      </nav>
    </GameScreen>
  )
}
