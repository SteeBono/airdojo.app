# Assets

Runtime assets are authored under `assets-src/`. Development serves logical `/models/`, `/audio/` and `/environment/` paths directly; production resolves those same paths from a content-addressed asset pack. See [asset pack format and pipeline](asset-pack.md). Keep original artwork and licenses with contributions as appropriate. An asset being usable in the application does not necessarily mean it can be redistributed as a standalone source file.

![Asset contribution paths](../diagrams/assets.svg)

- [Vehicle models and wheels](vehicles.md)
- [Skins and paint presets](skins.md)
- [Engine sound profiles](engine-audio.md)
- [Boost, movement and environment audio](sound-effects.md)
- [Music and artist credits](music.md)

## Local audio setup

The RONCO SOUND EFFECTS engine recordings are licensed for use in AirDojo, not for standalone redistribution or resale. Install a separately licensed compatible set locally under `assets-src/audio/engines/`, or configure your own profile. The public source archive does not include these recordings. The music recordings are also excluded pending confirmation of redistribution rights; the playlist retains attribution and expected paths. The core frontend and WASM build do not require these media files, but playback of missing tracks or samples will not work. Use valid local replacements when testing audio.

Vehicle models were created with Meshy; other sound effects were created with ElevenLabs. Review the applicable asset licenses before making any generated or third-party assets public. Credit does not replace permission. See [third-party notices](../../THIRD_PARTY_NOTICES.md).

## Publishing a build with audio

The public source tree excludes 13 engine WAVs and four music MP3s. The playlist, engine profile, license notice, impacts and other sound effects stay in the repository. The build looks for the optional recordings in `assets-src/audio/engines/` and `assets-src/audio/music/`. There is no need to copy files back into `public/`.

1. Check what Git already tracks. The following command should print no recording paths.

   ```sh
   git ls-files -- "assets-src/audio/engines/*.wav" "assets-src/audio/music/*.mp3" "public/audio/engines/*.wav" "public/audio/music/*.mp3"
   ```

   Ignore rules apply only to untracked files. If Git lists restricted files, review the paths and use `git rm --cached -- <path>` for each one to keep the local copy. Review the staged changes. Removing a path from the next commit leaves earlier commits unchanged.

2. A hosted build sees only its checkout and files provided to the build job. For a deployment with audio, supply authorized recordings privately to the build environment before Vite runs, or publish the output of a local build that has them. Keep source recordings and build credentials out of Git. Confirm permission for the chosen distribution method.
3. Run `npm run assets:audit` in that environment. Investigate any missing tracks or samples you intend to ship. In this catalogue the public build includes 94 runtime files. With all 17 optional recordings present the count is 111. Unconfigured skins and authoring originals do not enter either build.
4. Run `npm run build` and `npm run test:e2e:production`. Deploy the complete `dist/` directory, including every hashed pack. A successful build or an audible menu click alone cannot confirm the presence of the optional files.
