# AirDojo

**Master your mechanics. Anywhere.**

[Play AirDojo](https://airdojo.app) · [Contributing](CONTRIBUTING.md) · [Documentation](docs/README.md) · [GitHub](https://github.com/SteeBono/airdojo.app)

AirDojo is an independent, browser-based training playground for Rocket League players. Practise aerial control, air roll, dodges, flips, kickoffs and custom rings courses without installing or launching the game.

The simulation uses [RocketSim](https://github.com/ZealanL/RocketSim), built on Bullet Physics and compiled to WebAssembly through a custom C++ bridge. Physics runs at a fixed 120 Hz, independently of rendering. RocketSim is a third-party reimplementation, not the original Rocket League engine. Some mechanics and camera behaviour may differ from the game.

![AirDojo architecture overview](docs/diagrams/overview.svg)

## Features

| Area | Description |
| --- | --- |
| Learn | Orientation, control concepts and visual explanations. |
| Practice | Air roll, spatial movement, dodge direction, half flips, speed flips, diagonal flips, kickoff, arena free play and rings courses. |
| Progress | Training results and local progress. |
| Settings | Controller bindings, camera, vehicle appearance, audio and simulation options. |
| Dev | Multi-vehicle playground and runtime diagnostics. |

A controller is recommended. Compatible mobile and tablet browsers can run the WebAssembly simulation, but mobile controls and layout are not fully optimized.

## Getting started

Install Git and a current Node.js LTS release (Node 24 recommended) with npm. Clone the repository and run:

```bash
git clone https://github.com/SteeBono/airdojo.app.git
cd airdojo.app
npm ci
npm run dev
```

Open the URL printed by Vite. The repository includes the compiled WASM module, so normal frontend development does not require Docker or a C++ compiler. See [asset setup](docs/assets/README.md) for audio files that are not distributed with the source.

## Build and test

```bash
npm run build       # TypeScript and production bundle in dist/
npm run preview     # Preview the production bundle locally
npm run lint
npm run test:run
npm run format:check
```

For browser tests:

```bash
npx playwright install
npm run test:e2e
```

To rebuild the physics engine itself, use a Bash environment (Linux or WSL with Docker integration) and a running Docker daemon:

```bash
bash scripts/physics/build-wasm.sh
```

See the [physics build guide](docs/physics.md) for the pinned upstream revision, native overlay and reference fixtures. The frontend build does not rebuild WASM automatically.

## Project structure

| Directory | Responsibility |
| --- | --- |
| [`src/pages/`](src/pages) | Application pages and practice modes |
| [`src/vehicle/`](src/vehicle/README.md) | Physics world, vehicle lifecycle and runtime telemetry |
| [`src/physics/`](src/physics/README.md) | WASM bridge, coordinates, gameplay physics and tests |
| [`src/three/`](src/three/README.md) | Rendering, camera, models and effects |
| [`src/input/`](src/input/README.md) | Keyboard, controller and action mapping |
| [`src/engine/`](src/engine/README.md) | Orientation math and exercise rules |
| [`src/maps/`](src/maps/README.md) | Native course format and generation |
| [`src/audio/`](src/audio/README.md) | Engine, boost, movement and music playback |
| [`src/state/`](src/state) | Settings and UI state |
| [`src/analytics/`](src/analytics) / [`src/persistence/`](src/persistence) | Progress and local data storage |
| [`public/`](public) | Runtime assets |
| [`scripts/`](scripts) | Native build and development tooling |

## Contributing

Start with [CONTRIBUTING.md](CONTRIBUTING.md). Contributions do not have to involve physics or TypeScript; new skins, original models, sound profiles, music and courses are welcome when their licensing permits distribution.

| I want to… | Guide |
| --- | --- |
| Add a vehicle model or wheels | [Vehicle models](docs/assets/vehicles.md) |
| Create a skin | [Vehicle skins](docs/assets/skins.md) |
| Add engine audio | [Engine audio](docs/assets/engine-audio.md) |
| Add sound effects | [Sound effects](docs/assets/sound-effects.md) |
| Add a song | [Music](docs/assets/music.md) |
| Create a rings course | [Native maps](docs/maps.md) |
| Add a training mode | [Practice modes](docs/practice.md) |
| Work on the camera or renderer | [Rendering](src/three/README.md) |
| Work on physics or vehicle orchestration | [Physics](docs/physics.md) · [Vehicle runtime](src/vehicle/README.md) |

## Credits

Developed by [Stefano Bono](https://github.com/SteeBono), for the Rocket League community.

- [RocketSim](https://github.com/ZealanL/RocketSim) by ZealanL and [Bullet Physics](https://github.com/bulletphysics/bullet3) power the simulation.
- [Three.js](https://github.com/mrdoob/three.js) and [React Three Fiber](https://github.com/pmndrs/react-three-fiber) power rendering.
- [Emscripten](https://github.com/emscripten-core/emscripten) builds the C++ bridge for the browser.
- [rl-map-editor](https://github.com/hajnalben/rl-map-editor) provides the basis for parts of the development-only map extractor.
- [Lethamyr](https://lethamyr.com/) created the original Lava Rings course. AirDojo's reconstruction is a separate preview.
- Vehicle models were created using [Meshy](https://www.meshy.ai/). Engine sounds were purchased from RONCO SOUND EFFECTS; other sound effects were created with [ElevenLabs](https://elevenlabs.io/). Music credits and original listening links appear during playback.

See [third-party notices](THIRD_PARTY_NOTICES.md) and [asset licensing](docs/assets/README.md). Third-party licenses do not automatically grant a license to AirDojo's own code or assets. A public repository is not itself a license. Check the applicable license before redistributing contributions or derivatives.

AirDojo is a work in progress. It is an independent fan project and is not affiliated with or endorsed by Psyonix or Epic Games. Rocket League and associated trademarks belong to their respective owners.
