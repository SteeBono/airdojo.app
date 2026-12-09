# Physics

See the [native build and physics guide](../../docs/physics.md) for rebuilding the WASM bridge, upstream pinning and fixtures. `engine.ts` is the typed facade, `rocketSimBridge.ts` binds native methods, and `coordinates.ts` handles unit and axis conversions. `telemetry.ts` and `ballTelemetry.ts` describe native buffer layouts. `fixedTimestep.ts` separates simulation frequency from frame rate.

Gameplay rules (free play, dodge, flip, kickoff, boost pads, native map progress) remain separate from rendering. Test deterministic scenarios against the existing native fixtures and keep bridge and decoder fields aligned.
