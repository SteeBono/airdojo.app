# Audio

![Audio pipeline](../../docs/diagrams/audio.svg)

`AudioActivation` and `AudioUnlock` handle browser audio activation. `AudioBufferCache` shares decoded buffers, while `EngineAudioManager` maintains independent playback state for each vehicle. Engine, neutral rev, boost, wind and movement mixers feed the vehicle output and spatial emitter. Listener position and orientation follow the active camera; never attach one vehicle's mute or output gain to another vehicle.

`VehicleAudioDriver` bridges physical telemetry to audio. `VirtualTransmission` computes virtual RPM and load. Music uses its own manager and playlist, with credits shown by `NowPlayingToast`.

See the contribution guides for [engine audio](../../docs/assets/engine-audio.md), [sound effects](../../docs/assets/sound-effects.md) and [music](../../docs/assets/music.md). Test activation, repeated mounting, independent vehicle volume and pause/resume.

Movement audio uses three active jump and double-jump samples and one dodge sample. Impact playback uses car-ball, ball-surface and car-surface recordings. Keep filenames descriptive and runtime paths aligned with the asset guides. Preserve license and music attribution information when renaming assets.

If a configured engine loop is unavailable, the engine mixer warns and stays silent. The transmission, boost, wind and movement mixers continue updating. Music skips missing tracks. Check the [release audio setup](../../docs/assets/README.md#publishing-a-build-with-audio) when preparing a build with licensed recordings.
