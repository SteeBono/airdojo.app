import { GameScreen } from '@/ui/shell/GameScreen'

const FEATURES = [
  {
    title: 'Realistic physics',
    description: 'Powered by RocketSim',
  },
  {
    title: '120 Hz simulation',
    description: 'Fixed-timestep physics',
  },
  {
    title: 'Browser native',
    description: 'Powered by WebAssembly',
  },
  {
    title: 'Controller ready',
    description: 'Customizable bindings',
  },
] as const

const CREDITS = [
  {
    name: 'RocketSim',
    author: 'ZealanL',
    description: 'Core physics simulation',
    url: 'https://github.com/ZealanL/RocketSim',
  },
  {
    name: 'Bullet Physics',
    description: 'Collision detection and rigid body dynamics',
    url: 'https://github.com/bulletphysics/bullet3',
  },
  {
    name: 'Three.js',
    description: 'Real-time 3D rendering',
    url: 'https://github.com/mrdoob/three.js',
  },
  {
    name: 'React Three Fiber',
    description: 'React integration for Three.js',
    url: 'https://github.com/pmndrs/react-three-fiber',
  },
  {
    name: 'Lethamyr',
    description: 'Original Lava Rings course design',
    url: 'https://lethamyr.com/maps/45',
  },
] as const

const ASSET_CREDITS = [
  {
    name: 'Meshy AI',
    category: '3D Models',
    description:
      'As a software developer rather than a 3D artist, I used Meshy AI to create the 3D models featured in AirDojo.',
    url: 'https://www.meshy.ai/',
  },
  {
    name: 'RONCO SOUND EFFECTS',
    category: 'Engine Audio',
    description:
      'Engine sound assets were purchased and licensed for use in AirDojo. These audio assets may not be independently redistributed, resold or shared without permission from the original rights holder.',
    url: null,
  },
  {
    name: 'ElevenLabs',
    category: 'Sound Effects',
    description: 'All other sound effects were generated using ElevenLabs AI.',
    url: 'https://elevenlabs.io/',
  },
  {
    name: 'Music & Artists',
    category: 'Soundtrack',
    description:
      'Music credits are displayed during playback, along with a direct link to listen to each track on its original platform. The soundtrack currently features four tracks, with room for more in the future.',
    url: null,
  },
] as const

export function CreditsPage() {
  return (
    <GameScreen
      title="Credits"
      eyebrow="Main menu / About AirDojo"
      description="Master your mechanics. Anywhere."
    >
      <div className="game-credits" data-menu-spatial>
        <section className="game-credits-intro">
          <div>
            <p className="game-eyebrow">Independent fan project</p>
            <h2 className="game-credits-title">Built for the Rocket League community</h2>
            <p>
              AirDojo is an independent, browser-based training playground designed for Rocket
              League players. Learn, practise and improve your mechanics without installing or
              launching the game.
            </p>
            <p>Developed by Stefano Bono. Feedback, suggestions and contributions are welcome.</p>
            <div className="game-credits-actions">
              <a
                href="https://github.com/SteeBono/airdojo.app"
                target="_blank"
                rel="noopener noreferrer"
                className="game-button game-button--primary"
                data-pad-primary
              >
                AirDojo on GitHub ↗
              </a>
              <a
                href="https://github.com/SteeBono"
                target="_blank"
                rel="noopener noreferrer"
                className="game-button game-button--secondary"
              >
                Developer GitHub ↗
              </a>
            </div>
          </div>
          <span className="game-credits-status">Work in progress</span>
        </section>

        <div className="game-credits-features">
          {FEATURES.map(({ title, description }) => (
            <div key={title} className="game-credits-feature">
              <h3>{title}</h3>
              <p>{description}</p>
            </div>
          ))}
        </div>

        <section className="game-credits-section">
          <h2 className="game-credits-title">About the project</h2>
          <p>
            AirDojo combines a custom C++ to WebAssembly bridge with a real-time 3D environment,
            bringing Rocket League-inspired physics and dedicated training exercises directly to
            your browser.
          </p>
          <p>
            RocketSim, a physics simulator also used to train machine learning agents, powers the
            simulation at a fixed rate of 120 ticks per second.
          </p>
          <p>
            From air roll and rings courses to speed flips, fast kickoffs and arena free play, the
            goal is to provide an accessible environment for mastering every mechanic.
          </p>
          <p>
            A controller is recommended for the best experience. WebAssembly also runs on compatible
            mobile and tablet browsers, although these devices are not fully optimized yet.
          </p>
        </section>

        <section className="game-credits-section">
          <h2 className="game-credits-title">Credits &amp; technologies</h2>
          <p>
            AirDojo is made possible by the work of the open-source and Rocket League communities.
          </p>
          <div className="game-credits-list">
            {CREDITS.map((credit) => (
              <a
                key={credit.name}
                href={credit.url}
                target="_blank"
                rel="noopener noreferrer"
                className="game-choice"
              >
                <div className="game-credits-link-copy">
                  <strong>{credit.name}</strong>
                  {'author' in credit && <span>By {credit.author}</span>}
                  <small>{credit.description}</small>
                </div>
                <span aria-hidden="true">↗</span>
              </a>
            ))}
          </div>
        </section>

        <section className="game-credits-section">
          <h2 className="game-credits-title">Assets, audio &amp; music</h2>
          <p>
            AirDojo combines AI-generated assets, commercially licensed audio and music from
            talented artists.
          </p>
          <div className="game-credits-list">
            {ASSET_CREDITS.map((credit) => (
              <article key={credit.name} className="game-credits-asset">
                <div className="game-credits-asset-heading">
                  <h3>{credit.name}</h3>
                  <span>{credit.category}</span>
                </div>
                <p>{credit.description}</p>
                {credit.url && (
                  <a
                    href={credit.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="game-button game-button--secondary"
                  >
                    Visit {credit.name} ↗
                  </a>
                )}
              </article>
            ))}
          </div>
          <aside className="game-credits-license">
            <h3>Third-party asset licensing</h3>
            <p>
              Third-party assets are subject to their respective licenses. Access to the AirDojo
              source code does not grant permission to redistribute or resell proprietary assets
              included in the application.
            </p>
          </aside>
        </section>

        <footer className="game-credits-disclaimer">
          <p>
            AirDojo is an independent fan project and is not affiliated with or endorsed by Psyonix
            or Epic Games. Rocket League and its associated trademarks belong to their respective
            owners.
          </p>
          <p>
            All third-party assets, audio recordings and music remain subject to their respective
            ownership and licensing terms. All rights belong to their respective rights holders.
          </p>
        </footer>
      </div>
    </GameScreen>
  )
}
