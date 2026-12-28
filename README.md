# AirDojo

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**Master your mechanics. Anywhere.**

[Play AirDojo](https://airdojo.app) · [Contributing](CONTRIBUTING.md) · [Documentation](docs/README.md) · [GitHub](https://github.com/SteeBono/airdojo.app)

![AirDojo gameplay preview](docs/images/airdojo-dev-multi-vehicle.png)

AirDojo is an independent, browser-based training playground for Rocket League players. Practise aerial control, air roll, dodges, flips and rings courses. In the Arena you can play freely, train kickoffs or work through 1,030 numbered shots and saves. No game installation is required.

## Why I built AirDojo

I wanted to make rings maps and custom mechanics training accessible to every Rocket League player, including those who play on console and cannot easily access PC workshop maps.

I built the visuals around a clear view of the car, the ball and the next target. My priority is responsive training on a wide range of devices.

AirDojo is designed to work across modern browsers and target 60 FPS even on ordinary office PCs with integrated graphics. Actual performance depends on the device, browser, map and graphics settings. No game installation or dedicated graphics card is required to try it.

## Features

| Area     | Description                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------- |
| Learn    | Orientation, control concepts and visual explanations.                                                  |
| Practice | Air roll, spatial movement, dodge direction, half flips, speed flips, diagonal flips and rings courses. |
| Arena    | Free Play, Kickoff, ten training drills, shot selection, predictions and goal replays.                  |
| Progress | Training results and local progress.                                                                    |
| Settings | Controller bindings, camera, video, audio and simulation options.                                       |
| Garage   | Vehicle models, skins, visual preview and test drive.                                                   |
| Dev      | Multi-vehicle playground and runtime diagnostics.                                                       |

A controller is recommended. Compatible mobile and tablet browsers can run the WebAssembly simulation, but mobile controls and layout are not fully optimized.

## Train in the Arena

Open **Play → Arena** and pick a session.

- **Free Play** lets you place the ball, practise recoveries and review goals from the player camera. Turn off **Goals and replays** under **Settings → Practice** to keep playing after a goal.
- **Kickoff** offers six starting positions and tracks the time to first contact.
- **Drills** cover finishing, wall play, passing, saves and shadow defence. Open **Shot list** with **1** or **D-pad up**. Choose a shot and drive or boost to begin. A goal or save marks it complete and moves you to the next unfinished shot. A missed attempt repeats the same setup.

Try **Saves → Wide → #110** for a high diagonal with the car facing partly towards its own goal. The **Wide** filter collects 200 additional setups across seven drills. The total includes mirrored shots. Completion marks stay in this browser.

See [shot numbers and controls](docs/practice.md#shot-lists-and-progression), [training assists](docs/practice.md#free-play-training-assists) and [goal replays](docs/practice.md#free-play-goals-and-replays).

## Current status

AirDojo is an active work in progress. Some mechanics and camera behaviour may differ from Rocket League.

### Arena and camera

Arena Free Play includes a procedural stadium with curved banks, goals, boost pads and independent render materials. Ball Cam and Car Cam use empirical camera models informed by local reference telemetry and playtesting. Ball impacts, vehicle-surface contacts and movement feedback have dedicated visual and audio effects. The simulation remains powered by RocketSim.

New installations use radial stick response, analogue throttle/brake, antialiasing, physics interpolation and Enhanced environment quality. The FPS limit defaults to Unlimited, render resolution to Auto, and the FPS counter is off. Ultra-light and adaptive resolution are opt-in. Existing valid saved preferences remain intact. Axial stick response is also available.

### Performance and offline play

The December 2026 stabilization benchmark completed all five dynamic Free Play profiles on an Intel Core i7-1355U with integrated Iris Xe graphics (Edge, 1280 × 720). Enhanced and Ultra-light averaged 59.95 and 59.99 FPS respectively at 100% render resolution, while the simulation sustained approximately 120 ticks/s. Ultra-light reduced measured GPU rendering time by 38.4% in the instrumented profiles. These are local benchmark observations, not minimum hardware requirements or guaranteed FPS.

The production build downloads one or more versioned asset packs and caches the application for offline use after successful preparation. Initial preparation requires connectivity. The browser may evict cached data. See [asset pack](docs/assets/asset-pack.md), [benchmark results](docs/performance-benchmark-phase2.md#validation-results) and [resource lifecycle investigation](docs/memory-leak-investigation.md#validation-results).

See [telemetry and empirical development](docs/telemetry.md) for capture scripts, comparison methodology and known limitations.

## Architecture

The simulation uses [RocketSim](https://github.com/ZealanL/RocketSim), built on Bullet Physics and compiled to WebAssembly through a custom C++ bridge. RocketSim is a third-party reimplementation, not the original Rocket League engine.

![AirDojo runtime architecture: controller input, world orchestration, vehicle controllers, RocketSim, Three.js and audio](docs/diagrams/system-overview.svg)

The world owns the fixed 120 Hz simulation clock and advances the shared RocketSim arena once per normal physics tick, regardless of the number of registered vehicles. Vehicle controllers apply inputs and capture telemetry; presentation and audio consume the synchronized runtime state. Rendering runs independently of the physics tick rate.

- **Input:** keyboard and gamepad bindings, with independent input sources for scripted vehicles.
- **World:** simulation lifecycle, fixed timestep, vehicle registry and shared physics stepping.
- **Vehicles:** control application, telemetry, gameplay callbacks and respawn handling.
- **Physics:** custom TypeScript/C++ WebAssembly bridge to RocketSim and Bullet Physics.
- **Rendering:** React Three Fiber and Three.js for vehicle models, camera, maps and visual effects.
- **Audio:** independent per-vehicle audio managers, spatial audio and separate music playback.

See the [architecture guide](docs/architecture.md) for the frame loop, coordinate conversions and runtime details, and [Game UI](docs/game-menu.md) for the DOM menu architecture.

## Getting started

Install Git and a current Node.js LTS release (Node 24 recommended) with npm. Clone the repository and run:

```bash
git clone https://github.com/SteeBono/airdojo.app.git
cd airdojo.app
npm ci
npm run dev
```

Open the URL printed by Vite. The repository includes the compiled WASM module, so normal frontend development does not require Docker or a C++ compiler. Runtime media is served from `assets-src/` in development and packed by the production build. See [asset setup](docs/assets/README.md) for required assets and optional licensed audio files that are not distributed with the source.

A fresh public checkout runs without the optional engine recordings and music. For local audio and deployments, read [asset setup](docs/assets/README.md#local-audio-setup) before building. Only older workspaces with media under `public/` need `npm run assets:migrate`.

## Build and test

```bash
npm run assets:audit
npm run check          # UI imports, lint, Vitest, offline tests, asset tests and production build
npm run format:check
npm run preview        # Serve the resulting dist/ locally
```

For browser tests, stop the preview server first. Playwright starts its own servers.

```bash
npx playwright install chromium
npm run test:e2e
npm run test:e2e:production  # Uses the dist/ built by npm run check
```

See the [release checklist](docs/regression.md) for staging checks, audio verification and an offline smoke test.

To rebuild the physics engine itself, use a Bash environment (Linux or WSL with Docker integration) and a running Docker daemon:

```bash
bash scripts/physics/build-wasm.sh
```

See the [physics build guide](docs/physics.md) for the pinned upstream revision, native overlay and reference fixtures. The frontend build does not rebuild WASM automatically.

## Project structure

| Directory                                                                 | Responsibility                                         |
| ------------------------------------------------------------------------- | ------------------------------------------------------ |
| [`src/pages/`](src/pages)                                                 | Application pages and practice modes                   |
| [`src/ui/`](src/ui)                                                       | Shared DOM UI, navigation, settings and theme          |
| [`src/vehicle/`](src/vehicle/README.md)                                   | Physics world, vehicle lifecycle and runtime telemetry |
| [`src/physics/`](src/physics/README.md)                                   | WASM bridge, coordinates, gameplay physics and tests   |
| [`src/three/`](src/three/README.md)                                       | Rendering, camera, models and effects                  |
| [`src/input/`](src/input/README.md)                                       | Keyboard, controller and action mapping                |
| [`src/engine/`](src/engine/README.md)                                     | Orientation math and exercise rules                    |
| [`src/maps/`](src/maps/README.md)                                         | Native course format and generation                    |
| [`src/audio/`](src/audio/README.md)                                       | Engine, boost, movement and music playback             |
| [`src/state/`](src/state)                                                 | Settings and UI state                                  |
| [`src/analytics/`](src/analytics) / [`src/persistence/`](src/persistence) | Progress and local data storage                        |
| [`assets-src/`](assets-src)                                               | Source media and runtime asset pack inputs             |
| [`public/`](public)                                                       | Favicon, PWA icons and manifest                        |
| [`scripts/`](scripts)                                                     | Native build and development tooling                   |

## Contributing

Start with [CONTRIBUTING.md](CONTRIBUTING.md). Contributions do not have to involve physics or TypeScript; new skins, original models, sound profiles, music and courses are welcome when their licensing permits distribution.

| I want to…                               | Guide                                                                 |
| ---------------------------------------- | --------------------------------------------------------------------- |
| Add a vehicle model or wheels            | [Vehicle models](docs/assets/vehicles.md)                             |
| Create a skin                            | [Vehicle skins](docs/assets/skins.md)                                 |
| Add engine audio                         | [Engine audio](docs/assets/engine-audio.md)                           |
| Add sound effects                        | [Sound effects](docs/assets/sound-effects.md)                         |
| Add a song                               | [Music](docs/assets/music.md)                                         |
| Create a rings course                    | [Native maps](docs/maps.md)                                           |
| Add a training mode                      | [Practice modes](docs/practice.md)                                    |
| Work on the camera or renderer           | [Rendering](src/three/README.md)                                      |
| Work on physics or vehicle orchestration | [Physics](docs/physics.md) · [Vehicle runtime](src/vehicle/README.md) |

## Credits

Developed by [Stefano Bono](https://github.com/SteeBono), for the Rocket League community.

- [RocketSim](https://github.com/ZealanL/RocketSim) by ZealanL and [Bullet Physics](https://github.com/bulletphysics/bullet3) power the simulation.
- [Three.js](https://github.com/mrdoob/three.js) and [React Three Fiber](https://github.com/pmndrs/react-three-fiber) power rendering.
- [Emscripten](https://github.com/emscripten-core/emscripten) builds the C++ bridge for the browser.
- [rl-map-editor](https://github.com/hajnalben/rl-map-editor) provides the basis for parts of the development-only map extractor.
- [Lethamyr](https://lethamyr.com/) created the original Lava Rings course. AirDojo's reconstruction is a separate preview.
- Vehicle models were created using [Meshy](https://www.meshy.ai/). Engine sounds were purchased from RONCO SOUND EFFECTS; other sound effects were created with [ElevenLabs](https://elevenlabs.io/). Music credits and original listening links appear during playback.

See [third-party notices](THIRD_PARTY_NOTICES.md) and [asset licensing](docs/assets/README.md) for credits and applicable asset terms.

## License

The original AirDojo source code is licensed under the [MIT License](LICENSE).

Third-party libraries and dependencies retain their respective licenses. The AirDojo name, logo, branding, audio assets, music, 3D models, textures and third-party maps are not covered by the MIT License unless explicitly stated otherwise.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the [asset licensing guide](docs/assets/README.md) for additional information. Check the applicable terms before redistributing assets or derivatives.

## Disclaimer

AirDojo is an independent fan project and is not affiliated with or endorsed by Psyonix or Epic Games. Rocket League and associated trademarks belong to their respective owners.

## Support AirDojo

AirDojo is a personal project that I develop in my spare time. If you enjoy using it and would like to support its continued development, you can make a voluntary donation using one of the methods below.

| Method             | Address or link                                |
| ------------------ | ---------------------------------------------- |
| Buy Me a Pizza     | `https://buymeacoffee.com/stfno.me`            |
| Bitcoin (BTC)      | `bc1qvkrnjtuknaxrczl50tjhhcurq4en0sg6w4d5zn`   |
| Bitcoin Cash (BCH) | `qrmr8nkhm7wkwyskshav2eq2mky6lp9vgs366qv9mf`   |
| Solana (SOL)       | `8CBikxLVrGLRdFXtWGoMeATz9k1bbVAVisDbyb7HneCG` |
| Ethereum (ETH)     | `0x34330e316954049596808A19F2cc9064c4E7c434`   |

Donations are entirely optional. Sharing AirDojo, reporting bugs and contributing to the project are also great ways to help. Thank you for your support!
