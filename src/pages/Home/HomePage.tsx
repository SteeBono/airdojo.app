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
    description:
      'All other sound effects were generated using ElevenLabs AI.',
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

export function HomePage() {
  return (
    <div className="pointer-events-auto absolute inset-0 flex min-h-0 items-center justify-center p-6 pt-24 pb-10">
      <div className="max-h-full w-full max-w-2xl overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-4xl font-semibold tracking-tight">
            AirDojo
          </h1>

          <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
            Work in progress
          </span>
        </div>

        <p className="mt-3 text-xl font-medium text-neutral-700">
          Master your mechanics. Anywhere.
        </p>

        <p className="mt-4 text-sm leading-relaxed text-neutral-600">
          AirDojo is an independent, browser-based training playground
          designed for Rocket League players. Learn, practise and
          improve your mechanics without installing or launching the game.
        </p>

        {/* Features */}
        <div className="mt-6 grid grid-cols-2 gap-2">
          {FEATURES.map(({ title, description }) => (
            <div
              key={title}
              className="rounded-xl border border-neutral-200 p-3"
            >
              <p className="text-sm font-semibold">
                {title}
              </p>

              <p className="mt-1 text-xs text-neutral-500">
                {description}
              </p>
            </div>
          ))}
        </div>

        {/* About */}
        <section className="mt-6">
          <h2 className="text-lg font-semibold">
            About the project
          </h2>

          <div className="mt-3 space-y-3 text-sm leading-relaxed text-neutral-600">
            <p>
              AirDojo combines a custom C++ to WebAssembly bridge
              with a real-time 3D environment, bringing Rocket
              League-inspired physics and dedicated training
              exercises directly to your browser.
            </p>

            <p>
              RocketSim, a physics simulator also used to train
              machine learning agents, powers the simulation
              at a fixed rate of 120 ticks per second.
            </p>

            <p>
              From air roll and rings courses to speed flips,
              fast kickoffs and arena free play, the goal is to
              provide an accessible environment for mastering
              every mechanic.
            </p>

            <p>
              A controller is recommended for the best experience.
              WebAssembly also runs on compatible mobile and
              tablet browsers, although these devices are not
              fully optimized yet.
            </p>
          </div>
        </section>

        {/* Credits */}
        <section className="mt-6 border-t border-neutral-200 pt-6">
          <h2 className="text-lg font-semibold">
            Credits &amp; technologies
          </h2>

          <p className="mt-2 text-sm text-neutral-600">
            AirDojo is made possible by the work of the
            open-source and Rocket League communities.
          </p>

          <div className="mt-4 divide-y divide-neutral-100">
            {CREDITS.map(credit => (
              <a
                key={credit.name}
                href={credit.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center justify-between gap-3 rounded-lg px-2 py-3 hover:bg-neutral-50"
              >
                <div>
                  <p className="text-sm font-semibold">
                    {credit.name}

                    {'author' in credit && (
                      <span className="font-normal text-neutral-500">
                        {' · '}{credit.author}
                      </span>
                    )}
                  </p>

                  <p className="mt-0.5 text-xs text-neutral-500">
                    {credit.description}
                  </p>
                </div>

                <span className="text-neutral-400 group-hover:text-neutral-900">
                  ↗
                </span>
              </a>
            ))}
          </div>
        </section>

        {/* Assets, Audio & Music */}
        <section className="mt-6 border-t border-neutral-200 pt-6">
          <h2 className="text-lg font-semibold">
            Assets, audio &amp; music
          </h2>

          <p className="mt-2 text-sm text-neutral-600">
            AirDojo combines AI-generated assets, commercially licensed
            audio and music from talented artists.
          </p>

          <div className="mt-4 divide-y divide-neutral-100">
            {ASSET_CREDITS.map(credit => (
              <div key={credit.name} className="px-2 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {credit.url ? (
                    <a
                      href={credit.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-semibold hover:underline"
                    >
                      {credit.name} ↗
                    </a>
                  ) : (
                    <p className="text-sm font-semibold">
                      {credit.name}
                    </p>
                  )}

                  <span className="rounded-md bg-neutral-100 px-2 py-1 text-[10px] font-medium text-neutral-500">
                    {credit.category}
                  </span>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-neutral-500">
                  {credit.description}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <p className="text-xs font-semibold text-amber-800">
              Third-party asset licensing
            </p>

            <p className="mt-1 text-xs leading-relaxed text-amber-700">
              Third-party assets are subject to their respective licenses.
              Access to the AirDojo source code does not grant permission
              to redistribute or resell proprietary assets included in
              the application.
            </p>
          </div>
        </section>

        {/* Developer */}
        <section className="mt-6 border-t border-neutral-200 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">
                Developed by Stefano Bono
              </p>

              <p className="mt-1 text-xs text-neutral-500">
                Built for the Rocket League community.
              </p>
            </div>

            <a
              href="https://github.com/SteeBono"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-neutral-200 px-4 py-2 text-sm font-medium hover:bg-neutral-50"
            >
              GitHub ↗
            </a>
          </div>

          <a
            href="https://github.com/SteeBono/airdojo.app"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 block rounded-lg bg-neutral-900 px-4 py-3 text-center text-sm font-medium text-white hover:bg-neutral-800"
          >
            AirDojo on GitHub ↗
          </a>

          <p className="mt-4 text-xs leading-relaxed text-neutral-500">
            AirDojo is currently under active development.
            Feedback, suggestions and contributions are welcome.
          </p>
        </section>

        {/* Disclaimer */}
        <footer className="mt-6 space-y-2 border-t border-neutral-200 pt-4">
          <p className="text-[11px] leading-relaxed text-neutral-400">
            AirDojo is an independent fan project and is not
            affiliated with or endorsed by Psyonix or Epic Games.
            Rocket League and its associated trademarks belong
            to their respective owners.
          </p>

          <p className="text-[11px] leading-relaxed text-neutral-400">
            All third-party assets, audio recordings and music remain
            subject to their respective ownership and licensing terms.
            All rights belong to their respective rights holders.
          </p>
        </footer>
      </div>
    </div>
  )
}