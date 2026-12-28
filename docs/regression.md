# Release regression

Use Node.js 24 and install the locked dependencies with `npm ci`. If upgrading a checkout from before the Asset Pack, stop Vite and run `npm run assets:migrate` once. Source assets must exist in `assets-src`; optional locally licensed audio is not required for the CI checkout.

## Automated checks

```sh
npm run assets:audit
npm run check
npx playwright install chromium
npm run test:e2e
npm run test:e2e:production
```

`check` includes the production build. Production E2E starts `vite preview` using the already built `dist/`; it does not rebuild. Stop any existing dev/preview servers on ports 5173/4173. The suites run with one worker to avoid competing GPU contexts and focus events. For Linux CI, install browser system dependencies with `npx playwright install --with-deps chromium`. Run these commands in the same checkout that will supply the release. A passing build alone does not publish the site.

Development E2E covers DOM navigation, virtual standard gamepad, settings persistence, fullscreen, Garage selection, all nine mode entry/exit paths, both curated/procedural Rings, automatic start and pause/Settings/Resume. Production E2E verifies the versioned Cache Storage contains every `.data` listed in its manifest, each at most 20 MiB, no loose media entries, all manifest resources and the native WASM; it then reloads offline and opens previously unvisited pages and training modes. Detailed worker update/corruption scenarios remain in the Node offline tests. These are smoke/regression tests, not exhaustive scoring or physics correctness tests; the existing Vitest suite covers the latter separately.

```sh
npm run test:e2e -- --headed
npm run test:e2e:production -- --headed
npx playwright show-report
```

## Arena smoke test

1. Open **Play → Arena** with a clean profile. Enter Free Play. The FPS counter starts hidden. Toggle the selected predictions with **P** or **L3**.
2. Score with replays enabled. Check the goal effect, the player camera and skip with keyboard **X** or the bottom face button. Turn off goals and replays and score again. Free Play should continue without a reset.
3. Enter **Saves**, open the list with **1** or **D-pad up** and select **Wide**. Check for 40 rows and start #110. The ball should be visible in Ball Cam. A timeout or conceded goal retries the same shot.
4. Save a shot and reopen the list. The checkmark should survive a reload. Select **All** and choose a shot to restore the full rotation. In Ground shots, verify that Wide has 24 entries. Air dribbles has no Wide filter.
5. Check Kickoff separately. Its first-contact timer and records are independent of drill completion.

## Before publishing

- Run `git status --short` and review `git diff --cached --stat`. Keep local diagnostics, heap snapshots, credentials and restricted recordings out of the commit. The [audio checklist](assets/README.md#publishing-a-build-with-audio) covers tracked files and hosted builds.
- Run `npm run format:check` and `node --test benchmarks/*.test.mjs` in addition to the automated checks above. The latter tests benchmark helpers without running a performance benchmark.
- In the deployment preview, load a deep link such as `/practice?mode=arena&drill=save`. Verify that the app shell, WASM and every pack in `airdojo-assets.json` load successfully. Wait for offline preparation to finish, reload offline and enter another drill. See the [hosting guide](../scripts/offline/README.md).
- Test the release with a real gamepad. Verify music after a user gesture and engine audio under acceleration on the target build.

## Graphics checks on actual hardware

- Free Play: drive across white sidelines, center circle, goal area and goal stripe. The car's shadow should darken field paint and grass continuously; the car and opaque walls must still occlude it. Repeat with Enhanced, Minimal and Ultra-light. Inspect grazing camera angles for flicker.
- Reset the ball at ground level, including with interpolation on/off: the two projected rings should coincide as a single white ring with no double-opacity. Roll the ball, launch it and observe the inner ring gradually shrink; it should expand and merge when the ball lands. Check curved banks, goal floors and Kickoff as well.
- Verify the shadow/marker corrections do not change collision geometry or the visibility of the ball behind opaque surfaces.
- Repeat Garage and Practice transitions while inspecting renderer counts and heap snapshots. Use a real controller in addition to the simulated D-pad; check fullscreen/PWA install and GPU diagnostics in Edge and macOS.

Do not treat passing browser smoke tests as proof of GPU performance or absence of memory leaks. Record device, quality, resolution, refresh rate and repeated-session measurements before release.

## Performance baseline and focused lifecycle checks

Hardware-dependent benchmarks are opt-in, not CI FPS gates. Rebuild before
preview-based measurements. See [Phase 2 results](performance-benchmark-phase2.md#validation-results)
and [memory isolation results](memory-leak-investigation.md#validation-results).
For changes to GLTF ownership, run the focused disposal regression tests:

```sh
npx vitest run src/three/ownedGltfScene.test.ts src/three/ownedGraphicsResources.test.ts
```

See [GLTF ownership](memory-leak-investigation.md#ownership-review-note) for the scope of the disposal tests. Keep the hardware checks separate from the automated suite.
