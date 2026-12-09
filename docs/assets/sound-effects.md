# Sound effects

Boost, movement and wind audio are separate from engine recordings.

| Asset | Runtime configuration |
| --- | --- |
| `public/audio/boosts/standard/` | `src/audio/BoostAudioProfiles.ts`, `BoostMixer.ts` |
| `public/audio/movement/` | `MovementEvents.ts`, `MovementMixer.ts` |
| `public/audio/environment/wind_loop.wav` | `WindMixer.ts` |

Boost profiles have a `basePath`, loop filename, volume and optional start/end filenames. Existing movement events use `jump.wav`, `double_jump.wav` and `dodge.wav`. Use clean loop points and balanced levels. Prefer original or properly licensed WAV assets.

Add a profile or update the relevant mixer configuration, then test in-game rather than auditioning a standalone file only. Verify start/stop, respawn, pause, multiple cars and distance attenuation. Audio starts only after browser activation; see [audio runtime](../../src/audio/README.md).
