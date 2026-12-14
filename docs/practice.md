# Practice modes

Practice mode selection and URL handling live in `src/pages/Practice/PracticePage.tsx` and `PracticeModeSelector.tsx`. Mode components and hooks live in `src/pages/Practice/modes/`.

![Practice modes](diagrams/practice.svg)

## Add a mode

1. Add a mode identifier to `PracticeModeSelector.tsx` and update navigation, URL parsing and dispatch in `PracticePage.tsx`.
2. Create a mode component and a hook for exercise state. Use an existing mode with similar lifecycle as a template.
3. For physical training, compose `PhysicsWorld`, `PhysicsWorldDriver` and `PlayerVehicle` following an existing mode. Register unique vehicle IDs; do not introduce another world step callback.
4. Put deterministic evaluation rules in `src/physics/` or orientation-only logic in `src/engine/`. Use `onPhysicsTick` for authoritative evaluation and `onFrame` for presentation. Reuse shared HUD, controls, pause and respawn handling.
5. Add tests for success, timeout, reset and mode switches. Test keyboard and controller menus. Record results via the existing analytics/persistence interfaces where applicable.

The flip modes share selection under Flip. Arena free play has ball and boost-pad actions. Rings use validated native maps, while the air roll trainer uses orientation and input exercises rather than the physical world.

Arena Free Play uses the procedural stadium, native boost pads, configurable Ball Cam and Car Cam, ball repositioning actions, impact effects and spatial audio. See [rendering](../src/three/README.md) and [physics](physics.md).
