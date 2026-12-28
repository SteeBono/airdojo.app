# Contributing to AirDojo

Thank you for helping improve AirDojo. Small, focused changes are welcome, including fixes, exercises, original assets and documentation.

## Workflow

1. Open an issue for a substantial change or describe the problem you want to solve.
2. Fork the repository, create a branch and install dependencies with `npm ci`.
3. Follow the relevant guide in the [documentation index](docs/README.md).
4. Add or update tests. Run `npm run check` and `npm run format:check`. Follow the [regression checklist](docs/regression.md) for browser and deployment checks.
5. Open a pull request with a concise explanation, verification steps and any limitations. For visual or audio changes, include a screenshot or a short recording when useful.

Keep changes focused. Prefer TypeScript types, explicit units and clear names. Keep comments about current behaviour and non-obvious invariants rather than development history. Do not mix unrelated refactors with physics changes. Use Prettier for formatting, but avoid formatting unrelated files in a pull request.

## Testing gameplay changes

Test controller and keyboard input, pause/resume, respawn, switching modes and varying frame rates as appropriate. For physics changes, include deterministic fixtures or a small reproduction. Changes to the native bridge must keep the generated WASM, declarations and telemetry layout in sync. See [physics](docs/physics.md).

For performance or renderer lifecycle changes, compare a production build on
the same hardware and settings using the [dynamic benchmark](docs/performance-benchmark-phase2.md)
and [memory isolation suite](docs/memory-leak-investigation.md). Report measured
results and limitations rather than promising universal FPS or zero leaks.

## Contributing Arena drills

Use the [drill catalogue](docs/practice.md#shot-lists-and-progression) to find the relevant drill ID. Preserve shot numbers when adding setups. Saved checkmarks refer to the drill ID and number, so inserting a pair in the middle can transfer progress to the wrong shot. Test both sides against native geometry and update the catalogue and filter counts. See [Arena simulation](src/physics/README.md#arena-training) for the code paths.

## Asset contributions

Submit assets only if you created them or have permission to distribute them with the project and its source repository. Include author, original URL and license or permission details. Do not upload proprietary engine samples, commercial sound packs, extracted game assets, or personal credentials. The [asset guides](docs/assets/README.md) explain the expected formats.

Do not include `node_modules`, build output, local editor/assistant settings, test reports or fetched native source. Do not assume publicly accessible files are freely redistributable.
