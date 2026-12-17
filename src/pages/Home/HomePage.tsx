import { FullscreenButton } from '@/ui/platform/FullscreenButton'
import { GameUpdates } from '@/ui/platform/GameUpdates'
import { GameMenuLink } from '@/ui/components/GameMenuLink'

const MENU_ITEMS = [
  { to: '/play', title: 'Play', description: 'Free play, rings and mechanics training' },
  { to: '/learn', title: 'Learn', description: 'Understand the mechanics' },
  { to: '/garage', title: 'Garage', description: 'Vehicles and customization' },
  { to: '/progress', title: 'Progress', description: 'Review your training performance' },
  { to: '/settings', title: 'Settings', description: 'Controls, camera, graphics and audio' },
  { to: '/credits', title: 'Credits', description: 'Open source, contributors and licenses' },
] as const

/** Decorative 2D artwork only. No renderer, network requests or animation loop. */
function FlightArtwork() {
  return (
    <svg className="game-flight-art" viewBox="0 0 650 650" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="flight-ring" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#e4f8ff" />
          <stop offset=".35" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#075985" />
        </linearGradient>
        <linearGradient id="flight-trail" x1="0" y1="1" x2="1" y2="0">
          <stop stopColor="#f97316" stopOpacity="0" />
          <stop offset="1" stopColor="#fdba74" />
        </linearGradient>
      </defs>
      <g transform="rotate(32 360 290)">
        {[0, 1, 2, 3, 4].map((ring) => (
          <g key={ring} opacity={1 - ring * 0.17}>
            <ellipse
              cx={360 - ring * 37}
              cy={290 + ring * 45}
              rx={116 - ring * 15}
              ry={164 - ring * 20}
              stroke="url(#flight-ring)"
              strokeWidth={ring === 0 ? 5 : 2}
            />
            <ellipse
              cx={360 - ring * 37}
              cy={290 + ring * 45}
              rx={126 - ring * 15}
              ry={174 - ring * 20}
              stroke="#38bdf8"
              strokeOpacity=".24"
              strokeDasharray="5 10"
            />
          </g>
        ))}
      </g>
      <path
        d="M90 570 Q210 440 360 290 T535 115"
        stroke="url(#flight-trail)"
        strokeWidth="3"
        strokeDasharray="15 10"
      />
      <path d="M535 115l-36 9 18 8 8 18z" fill="#fdba74" />
      <path d="M75 130H185M75 130V175M565 480V525H455" stroke="#7dd3fc" strokeOpacity=".5" />
      <g fill="#7dd3fc" opacity=".6" fontSize="12" fontFamily="monospace">
        <text x="75" y="116">
          AIR CONTROL / 01
        </text>
      </g>
    </svg>
  )
}

export function HomePage() {
  return (
    <section className="game-home" data-menu-spatial data-pad-scroll aria-labelledby="home-title">
      <div className="game-home-content">
        <div className="game-home-menu">
          <p className="game-eyebrow">Mechanics training / Main menu</p>
          <h1 className="game-wordmark" id="home-title">
            Air<span>Dojo</span>
          </h1>
          <nav aria-label="Main menu" className="game-menu-list">
            {MENU_ITEMS.map((item, index) => (
              <GameMenuLink
                key={item.to}
                {...item}
                primary={index === 0}
                index={String(index + 1).padStart(2, '0')}
              />
            ))}
          </nav>
          <div className="game-platform-actions">
            <FullscreenButton />
            <GameUpdates />
          </div>
        </div>
        <div className="game-home-hero">
          <FlightArtwork />
          <div className="game-hero-copy">
            <p className="game-eyebrow">Train anywhere</p>
            <p className="game-hero-title">
              Master your
              <br />
              <span>mechanics.</span>
            </p>
            <p className="game-hero-detail">RocketSim powered · 120 Hz · Browser native</p>
          </div>
        </div>
      </div>
    </section>
  )
}
