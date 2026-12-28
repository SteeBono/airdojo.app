# Asset pack

The game uses the same logical paths in development and production. Keep the original media and authoring files in `assets-src/`, not `public/`. `public/` is reserved for the favicon, installation icons and manifest.

## Commands

```sh
npm run assets:migrate  # One-time move for workspaces using public/models, audio, environment
npm run dev             # Serves individual assets directly from assets-src
npm run assets:audit    # Report missing and unconfigured runtime assets
npm run test:assets     # Node 22.12+ (same baseline as Vitest; Node 24 recommended)
npm run build           # Generates content-addressed packs in dist
npm run preview         # Tests the actual packed distribution
```

Migration does not overwrite existing destination directories. In case of a conflict, merge the local directories manually before retrying. It moves the existing assets rather than downloading them. Git users can stage the tracked moves after inspecting `git status`; the local-only audio ignore rules cover both layouts. Do not force-add restricted audio.

## Source and distribution

- `assets-src/models`: self-contained GLB 2.0, skin and wheel textures, authoring materials.
- `assets-src/audio`: local WAV/MP3/OGG/M4A, licenses and authoring materials.
- `assets-src/environment`: HDR/EXR environment images.
- `scripts/assets/build.ts`: deterministic build, required model/skin checks, embedded-resource checks and output hash.
- `scripts/assets/devMiddleware.ts`: direct runtime file delivery during Vite development, including audio byte ranges.
- `src/assets/assetPackFormat.ts`: shared index schema, runtime inclusion policy and format validation.
- `src/assets/assetPackReader.ts`: bounds-checked Blob reader and stable object URLs.
- `src/assets/assetPackLoader.ts`: exact offline cache selection and verified online fallback.
- `src/assets/assetResolver.ts`: environment-dependent logical URL resolution and document-scoped initialization.

Only GLB, skin/wheel textures, supported audio and environment formats enter the pack. Other source assets, generators, presets, masks and licenses remain in the source tree. The runtime catalog (`src/assets/runtimeAssetCatalog.ts`) includes only configured models, skins, wheel textures, environment and audio paths. Development middleware and the pack builder use this same catalog. Unconfigured media and authoring files remain untouched in `assets-src/` but are not served or packed. `npm run assets:audit` lists excluded media and missing assets; configure new assets before using them. Audio paths are derived from the same pure configuration and playlist used by the game. All configured vehicle skins, wheel textures, body models, ball model and the studio HDR are required at build time. Optional licensed audio may be absent from an open-source checkout. Music skips absent tracks. If an engine loop is missing, the engine mixer warns and leaves boost, wind and movement audio active. See [publishing with audio](README.md#publishing-a-build-with-audio). GLB must embed all images and buffers, because object URLs do not resolve relative external files. Runtime paths use ASCII letters, numbers, periods, underscores and hyphens; names are case-sensitive and case-insensitive collisions are rejected.

## Binary format (v1)

| Offset            |     Size | Description                                     |
| ----------------- | -------: | ----------------------------------------------- |
| 0                 |        8 | ASCII `AIRDOJO` followed by a zero byte         |
| 8                 |        4 | Format version, unsigned little endian          |
| 12                |        4 | UTF-8 JSON index length, unsigned little endian |
| 16                | variable | JSON array of sorted entries                    |
| 16 + index length | variable | Contiguous raw asset payload                    |

Each entry contains `path`, `offset`, `length`, `mimeType` and `sha256`. Offsets are relative to the payload start. All entries are sorted by path, have positive lengths and contiguous non-overlapping offsets. The reader validates the magic, version, index size (maximum 4 MiB), names, MIME types, hash syntax, ordering and complete payload bounds. Individual SHA-256 hashes enable auditing; normal runtime integrity is verified by the full pack hash in the offline manifest.

The payload is not compressed. This avoids decompression overhead and permits direct Blob slices; many of the media formats already use compression. The pack is not encryption or DRM.

## Runtime and updates

In development, `resolveAssetUrl('/models/brixen/scene.glb')` returns the original URL; the Vite middleware serves bytes from `assets-src`. No `.data` or Service Worker is required. Source files are not exposed by the runtime middleware. Restart Vite after asset layout migration and reload the page after modifying cached models/textures/audio. Use different ports for development and production preview to avoid an old worker controlling development.

In production, the build creates one or more `airdojo.<first 20 hex characters of SHA-256>.data` files. Assets are assigned in sorted path order to packs of at most 20 MiB (20,971,520 bytes), including the header and index. No individual asset is split; an asset that cannot fit fails the build with its path. Every pack uses the existing v1 format with its own relative offsets. The offline manifest lists each pack independently, with its byte length and full SHA-256. The Service Worker verifies every pack and caches the complete version together with JavaScript chunks, WASM and PWA resources. After offline preparation, the reader opens all exact verified cache entries as separate Blobs and builds a single logical lookup table, rejecting duplicate paths across packs. Only their headers and indexes are materialized as byte arrays during opening. Assets are sliced and assigned stable object URLs as required by the existing loaders. The `.hdr` suffix is preserved in a URL fragment for Drei's format detection. Cached object URLs last for the document lifetime; changing mode or skin does not duplicate them. This is not a streaming or range-download implementation for the whole pack: the initial download of all packs is complete, and Blob backing storage is browser-managed. Asset decoding and GPU allocation remain on demand.

If offline preparation fails, Continue online downloads and verifies all packs before opening the menu. It does not silently request unpacked production files. Recovery remains accessible independently of pack preparation. Hosting must use HTTPS or localhost (Web Crypto, Service Worker). With a restrictive CSP, allow `blob:` in the relevant image/media/connect directives; test against the actual hosting policy.

When only code changes, unchanged packs retain their URLs. The new worker checks the full hash of a matching entry in a prior AirDojo cache and reuses it without downloading it again. Prior caches survive until activation, following the existing update safeguards. When a runtime asset changes, only packs with new hashes require downloading; a size change or insertion may shift later pack boundaries. Delta updates within a pack are not implemented. Host `.data` files with `Content-Type: application/octet-stream` and immutable caching. Keep the offline manifest and worker revalidatable. Packs are generated by the build and should not be committed. The 20 MiB limit leaves headroom below Cloudflare Pages’ 25 MiB per-file limit; total download size and browser storage limits still apply.

The asset pack is a distribution format, not a way to evade redistribution restrictions. Verify that every asset included in a deployed build is licensed for that use. The pack contains locally installed eligible audio, if present.

## Verification

1. Run `npm run assets:migrate`, then check that the three directories have moved to `assets-src/`.
2. Run `npm run dev` and verify Garage, skins, audio, Free Play and Rings. Network requests should use individual logical asset paths.
3. Run `npm run build` and inspect `dist/`: one or more `.data` files, each at most 20 MiB, no individual `models`, `audio` or `environment` directories.
4. Open `npm run preview` on a separate port, finish the download, then reload offline. Test Garage, different skins, HDR lighting, sound effects, music and all training modes. Check that media resources use local Blob URLs.
5. Deploy a code-only change and confirm the worker reuses all unchanged packs. Change one runtime asset, rebuild and confirm changed pack filenames and safe update.
6. Test the online fallback with Service Worker storage disabled. Verify that a missing/corrupt pack shows an error rather than opening a broken game.

The isolated asset tests cover format bounds, deterministic builds, all-byte round trips, multi-pack size limits, duplicate-path rejection, stale pack cleanup, migration, development HTTP ranges and verified cache/online loading. Worker tests cover cache reuse and update safety. Full Vite builds and real Three.js/gameplay integration still require a configured project environment.
