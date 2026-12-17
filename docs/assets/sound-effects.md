# Sound effects

Boost, movement and wind audio are separate from engine recordings.

| Asset                                        | Runtime configuration                              |
| -------------------------------------------- | -------------------------------------------------- |
| `assets-src/audio/boosts/standard/`          | `src/audio/BoostAudioProfiles.ts`, `BoostMixer.ts` |
| `assets-src/audio/movement/`                 | `MovementEvents.ts`, `MovementMixer.ts`            |
| `assets-src/audio/environment/wind-loop.wav` | `WindMixer.ts`                                     |

Boost profiles have a `basePath`, loop filename, volume and optional start/end filenames. Movement events select `jump-1.wav` through `jump-3.wav`, `double-jump-1.wav` through `double-jump-3.wav`, and `dodge.wav`. Impact audio is configured in `src/audio/impactAudioSettings.ts` and uses `assets-src/audio/impacts/`. Use clean loop points and balanced levels. Prefer original or properly licensed WAV assets.

Add a profile or update the relevant mixer configuration, then test in-game rather than auditioning a standalone file only. Verify start/stop, respawn, pause, multiple cars and distance attenuation. Audio starts only after browser activation; see [audio runtime](../../src/audio/README.md).
