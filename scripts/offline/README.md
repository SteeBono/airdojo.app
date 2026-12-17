# Startup and offline game pack

The production build creates `dist/airdojo-assets.json` and `dist/airdojo-sw.js` after copying RocketSim and generating one or more `dist/airdojo.<hash>.data` files (maximum 20 MiB each, including headers and indexes). The manifest hashes every pack and the runtime shell, WASM and code chunks, excluding source artwork and source maps. See [asset pack](../../docs/assets/asset-pack.md). The worker verifies downloads and installs a complete cache before activation. Updates wait until all old controlled tabs close by default. From the main menu, Update & restart can activate a fully prepared worker explicitly when there is only one AirDojo window. Production music streams from local Blob URLs. Unchanged content-addressed packs are reused across cache versions after SHA-256 verification. Cache names start with `airdojo-` so Recovery can remove them. Offline storage is browser-managed and may be evicted.

## Local HDR environment (required once)

The existing Drei `studio` preset uses an external HDRI. Download the identical Studio Small 03 file (Poly Haven, CC0, Greg Zaal) from the pinned Drei assets revision and commit it under `assets-src/environment/`. This preserves the previous lighting. PowerShell from the repo root:

```powershell
New-Item -ItemType Directory -Force assets-src/environment | Out-Null
Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/pmndrs/drei-assets/456060a26bbeb8fdf79326f224b6d99b8bcce736/hdri/studio_small_03_1k.hdr' -OutFile 'assets-src/environment/studio_small_03_1k.hdr'
```

Check that the download is a valid Radiance HDR file. The asset pack build intentionally fails if it is absent. Music audio is already local; the now-playing toast uses its existing SVG icon rather than remote cover art.

## Verify on Windows

```powershell
npm run build
npm run preview -- --port 4173
```

1. Open http://localhost:4173, wait for the complete set of asset packs to download. Engine initialization is deferred until the first Practice or Dev entry. DevTools > Application > Service Workers should show the AirDojo worker; Cache Storage should contain `airdojo-game-<version>`.
2. Use the Network tab's Offline option, reload, and launch Practice (including Arena, Kickoff, Rings). Check settings, all vehicle models and skins, music, and recovery.
3. Return online before using full reset (it deletes offline files as well). Reset settings only must leave the asset pack and progress intact.
4. Deploy an updated build while the old tab is open. The new worker may wait; close all tabs, then reopen to activate it. Verify the new cache version and that old caches are removed.
5. Use `npm run dev` at the usual port 5173 for HMR. Do not run the production preview on the same origin/port as development. Dev intentionally skips service worker registration. The first Practice or Dev entry prepares the engine, reusable arena geometry, models and audio; later entries reuse document-scoped caches. Garage loads its own visual resources.

The app must be served from HTTPS or localhost, with SPA fallback for direct routes and appropriate MIME types. Serve `.data` as `application/octet-stream`, with immutable caching for its content-addressed filename. If a restrictive CSP is configured, allow `blob:` for image/media sources and Blob fetches; retain the existing WebAssembly policy. Serve `/airdojo-sw.js` and `/airdojo-assets.json` with `Cache-Control: no-cache` at the hosting layer. Disable CDN transformations of hashed files. Offline readiness is not guaranteed until a complete download succeeds. All hashed Vite chunks (including dynamically imported routes, modes and shared chunks) are precached under `/assets/`; code splitting changes when modules execute, not the initial offline download size. GPU shader compilation, map-specific mesh construction, audio decoding and native-world allocation still occur on demand; measure these separately before optimizing. The `/dev` physics playground retains its explicit canvas; the normal menu pages have none.

Run the isolated worker logic tests with `node --test scripts/offline/worker.test.mjs`. These simulate the browser APIs; the real offline browser test above is still required.

## Fullscreen, installation and updates

- Fullscreen is an explicit action in the main menu, other menu headers and the Practice pause menu. The whole document enters fullscreen, so navigating between routes does not recreate the fullscreen target. Browser permission and user activation are required; if a gamepad-only activation is denied, use a physical click or keyboard. Browser Escape may exit fullscreen.
- The production build includes `/manifest.webmanifest`, standalone display mode, and local 192/512 PNG icons. In Chrome/Edge use Install AirDojo when available, or the browser's install command. The first successful download is still required for offline play.
- On the first deployment of this UI, close older AirDojo windows once to let their old worker activate the new build. Subsequent updates are offered from Home when a new worker finishes installing. Close any other tabs/windows before choosing Update & restart. Settings and IndexedDB progress are not cleared by the update.
- Test an update by keeping build A open on Home, deploying build B on the same origin (restart preview if necessary), and revisiting Home or switching away and back. Wait for Update available, select Update & restart, then check the new cache and reload offline. Repeat with another tab open: activation must be rejected until it is closed.
