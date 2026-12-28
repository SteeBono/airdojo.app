# Documentation

To practise, start with [Arena training](practice.md#arena-training). The [shot list](practice.md#shot-lists-and-progression) explains selection, difficulty, Wide, retries and local progress. See [replays](practice.md#free-play-goals-and-replays) for the goal camera and skip controls.

For development, start with the [architecture overview](architecture.md). Before publishing, work through the [release checklist](regression.md).

| Topic                                           | Guide                                                |
| ----------------------------------------------- | ---------------------------------------------------- |
| Application and frame loop                      | [Architecture](architecture.md)                      |
| Game UI, menus, focus and Canvas boundaries     | [Game UI](game-menu.md)                              |
| Physics, native bridge, WASM and fixtures       | [Physics](physics.md)                                |
| Reference recordings, camera and control replay | [Telemetry](telemetry.md)                            |
| Practice modes and exercises                    | [Practice](practice.md)                              |
| Native maps, rings and extraction               | [Maps](maps.md)                                      |
| Models, skins, audio and music                  | [Assets](assets/README.md)                           |
| Vehicle lifecycle                               | [Vehicle runtime](../src/vehicle/README.md)          |
| Rendering and camera                            | [Three.js](../src/three/README.md)                   |
| Input and controller bindings                   | [Input](../src/input/README.md)                      |
| Orientation and exercise math                   | [Engine](../src/engine/README.md)                    |
| Performance and resource lifecycle              | [Performance audit](performance-audit.md)            |
| Static rendering benchmark                      | [Phase 1 benchmark](performance-benchmark.md)        |
| Dynamic gameplay and CPU/GPU timings            | [Phase 2 benchmark](performance-benchmark-phase2.md) |
| Memory isolation and GLTF lifecycle             | [Memory investigation](memory-leak-investigation.md) |
| Startup and shader preparation                  | [Startup performance](startup-performance.md)        |
| Offline preparation and deployment              | [Offline guide](../scripts/offline/README.md)        |
| Production asset format                         | [Asset pack](assets/asset-pack.md)                   |
| Release verification                            | [Regression checklist](regression.md)                |
| Audio playback                                  | [Audio](../src/audio/README.md)                      |

Diagrams are standalone SVG files in [`diagrams/`](diagrams). Update them when the relevant runtime contract changes.
