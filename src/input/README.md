# Input

`bindings.ts` defines configurable actions. `gamepad.ts` and `keyboardFallback.ts` acquire input, `useInputSource.ts` exposes snapshots, and `gameplayInputGate.ts` controls whether gameplay receives them. Menu navigation and controller identity are separate from gameplay controls. `src/three/carControls.ts` maps input snapshots to normalized physics controls.

When adding an action, update defaults, settings UI, keyboard/gamepad mapping and tests. Verify deadzone, sensitivity, pause/resume, tab focus and controller reconnect. Use the input frame priority before physics; do not poll input separately inside a native physics tick.

`controlResponse.ts` provides radial and axial stick response. Radial is the default; analogue throttle/brake is enabled by default. Existing valid saved preferences are preserved. An unsupported saved stick response falls back to radial.
