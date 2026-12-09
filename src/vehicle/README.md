# Vehicle runtime

![Vehicle lifecycle](../../docs/diagrams/vehicle-runtime.svg)

`PhysicsWorld` exposes the world handle. `PhysicsWorldDriver` is the sole frame callback that advances the world. `PhysicsWorldController` owns the native arena, fixed timestep and registry of participants.

`PhysicsVehicleController` manages one native vehicle, control application, physical telemetry and respawn. `PhysicsVehicle` connects it to rendering, audio and effects. `PlayerVehicle` adds player input and chase camera. `PhysicsBall` connects the optional ball to presentation. `vehicleRuntime.ts` and `runtimeSync.ts` expose reusable physical and presentation state without requiring per-tick React renders.

Register unique vehicle IDs and unregister on teardown. Native allocation/removal and world generation must remain consistent. Do not allow a car to step the arena itself; the world applies controls for all participants before a shared step. Use `onPhysicsTick` for gameplay rules and `onFrame` for HUD publication. Keep interpolated poses out of authoritative exercise validation.

See [architecture](../../docs/architecture.md) and [physics](../../docs/physics.md). Regression tests in this folder cover orchestration, runtime sync, removal and ball lifecycle.
