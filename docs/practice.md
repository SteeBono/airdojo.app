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

## Free Play training assists

Open **Settings > Training Assists** or use the Free Play pause menu to
select predictions. They start off. Your selection and visibility persist
across sessions. During play, press **P** or click the **left stick (L3)**
to hide or restore the selection. Both bindings can be changed. With no
selection the first toggle enables ball and current-input vehicle paths.

- **Ball trajectory** (orange) includes arena rebounds and assumes no future
  vehicle touches. [Ball model](physics.md#free-play-ball-trajectory-prediction)
- **Vehicle trajectory** shows neutral controls (Passive, white), held
  controls (Current input, cyan) or both (Comparison). Each ignores future
  ball contacts and boost pad pickups. [Vehicle model](physics.md#free-play-vehicle-trajectory-prediction)
- **Interception prediction** marks the first expected contact in green and
  traces the ball after the hit. The HUD shows time and normal approach
  speed, or approximate clearance if the car misses. [Contact model](physics.md#free-play-interception-prediction)
- **Shot prediction** marks a goal in the orange net in yellow or an own goal
  in the blue net in red. It shows time to score and, for a predicted touch,
  outgoing ball speed. A forecast only covers the selected time window.
  [Shot model](physics.md#free-play-shot-prediction)

Settings provides two duration sliders, one for the ball alone (default 3 s)
and one shared by the vehicle, interception and shot forecasts (default 2 s).
Both cover 1 to 3 simulated seconds in 0.5 s steps. Adjust indicator opacity
(15–100%) and size (50–200%) or reset all assists. A change in the controls
can change the next prediction. The Phase 3 native bridge supports full-state
vehicle prediction and gentle contacts. Older builds may show approximations.
