# Engine audio

Engine profiles are defined in `src/audio/EngineAudioProfiles.ts`. The current vehicle driver selects `sedanProfile` directly in `src/three/VehicleAudioDriver.tsx`; adding a profile alone will not make it selectable in Settings.

![Audio pipeline](../diagrams/audio.svg)

## Add a profile

1. Use recordings that you own or can distribute under the applicable license. Create `public/audio/engines/<profile-id>/loops/` and `one-shots/` locally.
2. Provide `custom_engine_idle_loop.wav` and paired load loops for each RPM sample, named `custom_engine_loop_<rpm>rpm_on_load.wav` and `custom_engine_loop_<rpm>rpm_off_load.wav`.
3. Create an `EngineAudioProfile` with `id`, `name`, `basePath` (for example `/audio/engines/my-engine`), `idleRPM`, `maxRPM`, `shiftRPM`, ascending `rpmSamples` and `volume`. Use `validateProfile` to catch invalid values. Optional one-shot filenames go under `one-shots/`; the neutral rev asset is relative to `basePath` and needs attack, loop, release and crossfade timings in seconds.
4. Test by selecting the profile in `VehicleAudioDriver.tsx`. If adding a permanent user-selectable engine, wire profile selection into settings and ensure each vehicle owns its playback state.
5. Audition acceleration, braking, shifts, neutral rev, airborne limiter and spatial attenuation. Check transitions and browser audio activation. Run the audio tests.

`EngineMixer` blends samples; `VirtualTransmission` calculates RPM and load; `NeutralRevMixer` handles rev/limiter transitions. `EngineAudioManager` owns playback per vehicle; decoded buffers are shared through `AudioBufferCache`.

RONCO SOUND EFFECTS files are not included in the public source archive. Do not submit purchased WAV files unless the rights holder explicitly permits source-file redistribution.
