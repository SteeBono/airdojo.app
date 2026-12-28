# Physics

See the [physics and native build guide](../../docs/physics.md) for the WASM bridge, upstream pinning and fixtures. `engine.ts` is the typed facade, `rocketSimBridge.ts` binds native methods, and `coordinates.ts` handles unit and axis conversions. `telemetry.ts` and `ballTelemetry.ts` describe native buffer layouts. `fixedTimestep.ts` separates simulation frequency from frame rate.

Gameplay rules (free play, dodge, flip, kickoff, boost pads, native map progress) remain separate from rendering. Test deterministic scenarios against the existing native fixtures and keep bridge and decoder fields aligned.

## Arena training

`arenaDrills.ts` defines the ten drill IDs and Classic setups. `arenaVariations.ts` builds the numbered lists. `arenaAngles.ts` supplies angled Expert saves and the appended Wide pairs. Define positions in RocketSim units with Z up. Blue defends negative Y. The `aim` point sets the car heading. `arenaSetup.ts` converts the values to scene coordinates before spawning.

`DrillAttempt` evaluates native contacts and goal crossings in simulation ticks. The shot list in `src/pages/Practice/modes/arena/` filters and shuffles references to the original numbered shots. Keep numbers stable when appending to a drill. The [practice guide](../../docs/practice.md#shot-lists-and-progression) describes completion and retry rules.

```sh
npx vitest run arenaDrills.test.ts drillAttempt.test.ts shotOrder.test.ts goalReplay.test.ts
npx playwright test e2e/arena.spec.ts e2e/goalReplay.spec.ts
```

## Procedural arena

`arenaGeometry.ts` is the shared procedural geometry generator in RocketSim Z-up Unreal units. The field half extents are 4096/5120 UU, ceiling 2048 UU, side lower bank radius 256 UU, back lower bank radius 160 UU and upper bank radius 512 UU. Corners connect tangent curves and a diagonal. The rounded goal opening, tunnel, rear and roof are generated procedurally. The goal floor includes a shallow 16 UU rise and transition.

`arenaPhysicsGeometry.ts` builds the curved collision mesh using eight curve segments and fourteen straight side subdivisions. Native flat floor, side-wall and ceiling planes remain authoritative; duplicate flat collision faces are omitted. `arenaCollision.ts` registers the mesh and native planes. Free-play placement uses the same arena dimensions and safety checks. The renderer uses the same underlying geometry, with material-only splits and a separate visual floor. It must not be used as an alternative collider.

There is one active arena implementation. Shape adjustments require coordinated review of collision, goal placement, visual floor and baked goal-net UVs. Recreate the world after changing geometry. See [rendering](../three/README.md), [arena diagnostics](../../tools/arena-lab/README.md) and [telemetry](../../docs/telemetry.md).

```sh
npm run test:run -- src/physics/arenaGeometry.test.ts src/physics/arenaPhysicsGeometry.test.ts src/physics/arenaCollision.test.ts src/physics/freePlayBall.test.ts src/physics/arenaSupersonic.test.ts
```

The arena is an independent procedural approximation, not the original game's collision data.
