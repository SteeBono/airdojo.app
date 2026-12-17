# Practice modes

`PracticePage.tsx` resolves the URL through `practiceModes.ts` and mounts exactly one entry from `session/sessionRegistry.ts`. The registry is exhaustive over `PracticeMode`. Each entry owns its exercise hook, scene and mode-specific controls. `session/SessionShell.tsx` owns scene preparation, pause, Settings, common HUD, performance display and action subscriptions. `shared/useLazyRef.ts` lazily initializes pure mutable runtimes per mount.

Modes are grouped in `modes/arena`, `modes/spatial`, `modes/dodge`, `modes/flips`, `modes/kickoff`, `modes/air-roll` and `modes/rings`. A change of mode unmounts the previous entry and starts a fresh local session, including its local counters and exercise selection. Persisted records and global settings are unaffected. Ball Cam is shared across Arena and Kickoff while the Practice route remains mounted. A Rings map change updates the existing session; it does not remount the mode entry. Pause and Settings do not unmount the active scene.

The registry uses module-scope `React.lazy` entries. The selected mode loads behind a keyed Suspense boundary; the three flip variants share one module. Changing a Rings map retains the same boundary and session. The first Practice or Dev entry runs `GameplayWarmup` before mounting a scene.

![Practice modes](diagrams/practice.svg)

The former Training page has been removed. Air Roll owns its exercise overlays and controls inside `modes/air-roll/`. `shared/DifficultySelector.tsx` is also used by Dodge. Cardinal target definitions live in `src/engine/targetOptions.ts` and are shared with Learn.

## Add a mode

1. Add a mode identifier and URL mapping to `practiceModes.ts`, register its session entry in `session/sessionRegistry.ts`, and add its Play navigation entry.
2. Create a mode folder with its session, scene and exercise hook. Compose `SessionShell` with the scene, HUD, pause controls and action callbacks. Use an existing mode with a similar lifecycle as a template.
3. For physical training, compose `PhysicsWorld`, `PhysicsWorldDriver` and `PlayerVehicle` following an existing mode. Register unique vehicle IDs; do not introduce another world step callback.
4. Put deterministic evaluation rules in `src/physics/` or orientation-only logic in `src/engine/`. Use `onPhysicsTick` for authoritative evaluation and `onFrame` for presentation. Reuse shared HUD, controls, pause and respawn handling.
5. Add tests for success, timeout, reset and mode switches. Test keyboard and controller menus. Record results via the existing analytics/persistence interfaces where applicable.

The flip modes share selection under Flip. Arena free play has ball and boost-pad actions. Rings use validated native maps, while the air roll trainer uses orientation and input exercises rather than the physical world.

Arena Free Play uses the procedural stadium, native boost pads, configurable Ball Cam and Car Cam, ball repositioning actions, impact effects and spatial audio. See [rendering](../src/three/README.md) and [physics](physics.md).
