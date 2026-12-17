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
