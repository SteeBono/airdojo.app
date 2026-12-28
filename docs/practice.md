# Practice modes

`PracticePage.tsx` resolves the URL through `practiceModes.ts` and mounts exactly one entry from `session/sessionRegistry.ts`. The registry is exhaustive over `PracticeMode`. Each entry owns its exercise hook, scene and mode-specific controls. `session/SessionShell.tsx` owns scene preparation, pause, Settings, common HUD, performance display and action subscriptions. `shared/useLazyRef.ts` lazily initializes pure mutable runtimes per mount.

Modes are grouped in `modes/arena`, `modes/spatial`, `modes/dodge`, `modes/flips`, `modes/kickoff`, `modes/air-roll` and `modes/rings`. A change of mode unmounts the previous entry and starts a fresh local session, including its local counters and exercise selection. Persisted records and global settings are unaffected. Ball Cam is shared across Arena and Kickoff while the Practice route remains mounted. A Rings map change updates the existing session; it does not remount the mode entry. Pause and Settings do not unmount the active scene.

The registry uses module-scope `React.lazy` entries. The selected mode loads behind a keyed Suspense boundary; the three flip variants share one module. Changing a Rings map retains the same boundary and session. The first Practice or Dev entry runs `GameplayWarmup` before mounting a scene.

![Practice modes](diagrams/practice.svg)

Air Roll owns its exercise overlays and controls inside `modes/air-roll/`. `shared/DifficultySelector.tsx` is also used by Dodge. Cardinal target definitions live in `src/engine/targetOptions.ts` and are shared with Learn.

## Add a mode

1. Add a mode identifier and URL mapping to `practiceModes.ts`, register its session entry in `session/sessionRegistry.ts`, and add its Play navigation entry.
2. Create a mode folder with its session, scene and exercise hook. Compose `SessionShell` with the scene, HUD, pause controls and action callbacks. Use an existing mode with a similar lifecycle as a template.
3. For physical training, compose `PhysicsWorld`, `PhysicsWorldDriver` and `PlayerVehicle` following an existing mode. Register unique vehicle IDs and use the existing world step callback.
4. Put deterministic evaluation rules in `src/physics/` or orientation-only logic in `src/engine/`. Use `onPhysicsTick` for authoritative evaluation and `onFrame` for presentation. Reuse shared HUD, controls, pause and respawn handling.
5. Add tests for success, timeout, reset and mode switches. Test keyboard and controller menus. Record results via the existing analytics/persistence interfaces where applicable.

The flip modes share selection under Flip. Arena free play has ball and boost-pad actions. Rings use validated native maps, while the air roll trainer uses orientation and input exercises rather than the physical world.

Arena Free Play uses the procedural stadium, native boost pads, configurable Ball Cam and Car Cam, ball repositioning actions, impact effects and spatial audio. See [rendering](../src/three/README.md) and [physics](physics.md).

## Arena training

Open **Play → Arena**. Free Play and Kickoff still accept their original
links, `/practice?mode=arena` and `/practice?mode=kickoff`. Kickoff uses the
same stadium and collision geometry as Free Play. Its six starting positions,
33 boost, timed first contact and records remain separate from the shooting drills.

Each drill uses `/practice?mode=arena&drill=<id>`. An unknown drill falls back
to Free Play. Open the pause menu and select **Choose arena training** to return to the list.

- **Finishing** includes ground shots, aerial shots, backboard rebounds and
  double taps. In double taps, put the first touch onto the backboard yourself.
- **Wall play & passing** includes wall shots, air dribbles from the wall or ground,
  backfield passes and wall passes.
- **Defence** includes saves and shadow defence. Cover the blue goal. Saves, shadow
  defence and backfield passes start with Ball Cam to keep the feed in view.

### Shot lists and progression

There are **1,030 numbered setups** across ten drills, including left and right versions. Use the ID in the drill URL above. The shot number is local to that drill.

| Drill              | ID            | Shots | Wide numbers |
| ------------------ | ------------- | ----: | ------------ |
| Ground shots       | `ground`      |   107 | 84–107       |
| Aerial shots       | `aerial`      |   107 | 84–107       |
| Backboard rebounds | `backboard`   |   107 | 84–107       |
| Double taps        | `double-tap`  |   107 | 84–107       |
| Wall shots         | `wall-shot`   |   107 | 84–107       |
| Air dribbles       | `air-dribble` |    83 | None         |
| Backfield passes   | `backfield`   |    83 | None         |
| Wall passes        | `wall-pass`   |    83 | None         |
| Saves              | `save`        |   123 | 84–123       |
| Shadow defence     | `shadow`      |   123 | 84–123       |

**All** includes the three Classic shots. Numbers 4–83 contain 20 shots per difficulty, from Easy to Expert. **Wide** selects the additional flank setups across Medium, Hard and Expert. They also appear in their respective difficulty filters. The seven drills with Wide contain 200 such shots in total.

In **Saves**, try #64 for a low switch, #110 for a steep descent or #116 for a low diagonal. Some starts face partly towards your own goal. The revised Expert shots #64–83 keep their existing completion marks. In **Shadow defence**, read the ball arriving from behind and recover towards blue.

Speeds in the list are launch speeds in km/h. RocketSim handles the flight,
rolling, bounces and car contacts.

- **1 / D-pad up** opens Shot list. It pauses the clock. Pick any shot to
  start there, or close the list to resume. Select a difficulty or **Wide** and
  then a shot to limit the rotation. Wide covers the new shots across difficulties.
  Pick a shot under All to restore the full rotation.
- **2 / D-pad down** toggles shuffle. Each shuffle creates a new order.
- **3 / 4** or **D-pad left / right** go to the previous or next shot.
- **Backspace / X (Xbox) / Square (PlayStation)** repeats the exact setup.
  These shortcuts follow Ball on Roof, Ball in Front, Pass Ball, Launch Ball
  and Reset in the bindings menu. Free Play keeps its original placements.

Release the controls and drive or boost to start. Pause > Attempt time sets
the per-session limit from 5 to 20 simulation seconds (default 8). Changing
the limit restarts the shot. No time is consumed while waiting, paused or
replaying. The shot list is also available in the pause menu.

For attacking drills, touch the ball and score in orange. The goal is the
completion criterion even in Double taps. There is no separate technique
grade. Defence requires a native car contact. After at least one second,
a clearance moving away from blue or wide of goal can qualify as a save.
A ball under control outside the goal can also qualify at the time limit.
This is a training heuristic. Conceding, missing or timing out without a
successful play retries the same feed.

A successful shot receives a checkmark and advances to the next unfinished
shot in the current order after feedback or replay. Once the list is complete,
it loops for further practice. Checkmarks are stored per drill in local browser
storage. If storage is blocked, progress lasts for the session. Turning goal
replays off skips the cutscene while keeping drill scoring active.

## Free Play training assists

Open **Settings → Training Assists** or use the Free Play pause menu to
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

## Free Play goals and replays

Open **Settings → Practice → Arena Free Play** or pause Free Play.

- **Goals and replays** is on by default. Turn it off for continuous play.
  The ball remains live after a goal. No celebration, launch, replay or
  automatic reset interrupts practice. Existing profiles with the old
  duration set to Off stay off.
- **Goal replay** selects the one to ten seconds before the goal (default
  five). Switching goals off preserves this duration and the delay.
- **Replay delay** controls the celebration in seconds of simulation time
  (default two, maximum four). **Instant** cuts straight to the replay
  and shows the explosion there only.

Once the ball fully crosses the opening, the game displays the outcome and
crossing speed. Orange is a goal and blue is an own goal. During the
celebration the native ball leaves the simulation. The car receives a
single upward and outward impulse, strongest near the goal. RocketSim
continues to simulate the car until playback begins. The blast, sparks
and shock wave use the goal colour. The short synthesized sound follows
master and movement volume.

The normal player camera stays on the car during the celebration.
Ball Cam transitions to Car Cam when the ball disappears. The selected
mode returns at kickoff. Playback uses the recorded player view, including
swivel, rear view, mode changes and dynamic field of view. The recorder keeps up to 0.65 seconds of
the car's follow-through, bounded by the delay. Playback uses a frozen
simulation and interpolated transforms. Pausing stops both timelines.
Click **Skip replay**, press **X** on the keyboard or use the bottom face
button (PlayStation Cross, Xbox A, Nintendo B). Release a held button
before pressing it again. The car, ball and boost pads reset at kickoff.

A reset or ball placement clears the lead-in. Early goals can have shorter
clips. The ring buffer holds 1,279 samples at 120 Hz (112,552 bytes including the player view).
No video is stored. The explosion and its sound are regenerated for
playback. Other game audio, wheel animations and boost pickups are not
recorded. The feature uses existing WASM exports.

**Training Assists** retains its own settings tab for predictions. The
FPS counter under **Video** is off by default. Saved choices persist.
