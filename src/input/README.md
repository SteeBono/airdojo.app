# Input

`bindings.ts` defines configurable actions. `gamepad.ts` and `keyboardFallback.ts` acquire input, `useInputSource.ts` exposes snapshots, and `gameplayInputGate.ts` controls whether gameplay receives them. Menu navigation and controller identity are separate from gameplay controls. `src/three/carControls.ts` maps input snapshots to normalized physics controls.

When adding an action, update defaults, settings UI, keyboard/gamepad mapping and tests. Verify deadzone, sensitivity, pause/resume, tab focus and controller reconnect. Use the input frame priority before physics; do not poll input separately inside a native physics tick.

`controlResponse.ts` provides radial and axial stick response. Radial is the default; analogue throttle/brake is enabled by default. Existing valid saved preferences are preserved. An unsupported saved stick response falls back to radial.

## Keyboard and mouse

The defaults use W/S for accelerate/reverse and forward/backward pitch, A/D for steer/yaw, right mouse for jump, left mouse for boost, Shift for powerslide/free air roll, Q/R for directional air roll, and Backspace for restart. Arrow keys remain secondary directions when the original direction binding has not been replaced and the arrow is not explicitly assigned elsewhere. All four directions and all gameplay button actions can be rebound from Settings > Controls > Keyboard & Mouse. Newly captured keys store a physical `KeyboardEvent.code`; older key-name bindings still work. Mouse buttons use `Mouse0` (left), `Mouse1` (middle), `Mouse2` (right), `Mouse3` (back), `Mouse4` (forward), or another button index delivered by the browser. Escape remains reserved for opening menus or cancelling capture. Wheel scrolling is not a held mouse button; OS/browser-reserved keys, driver gestures and navigation that never reach the page cannot be captured.

Unmodified previous default profiles migrate to the new defaults; customized profiles are preserved. Restore keyboard & mouse defaults does not reset controller bindings or training progress.

During gameplay the cursor is hidden. Clicking the game requests Pointer Lock; Escape, pause, results, modal dialogs and renderer errors release it. Browser policy may deny Pointer Lock, in which case cursor hiding and normal in-page mouse buttons still work. Menu clicks must not become gameplay inputs. Browser back/forward, middle-click and context menu defaults are suppressed during gameplay and active binding capture when the events are cancelable.

## Steam Input

Steam Input can emulate a standard gamepad (XInput on Windows) or keyboard and mouse. AirDojo accepts both through browser APIs, including mixed button and axis input. A standard mapped gamepad is preferred when both a raw device and an emulated device are exposed. The Controls screen displays the browser-reported mapping and supports rebinding available gamepad button indices. Configure Steam Input to send a standard gamepad layout to the browser or keyboard/mouse events; raw non-standard controller layouts are not guaranteed to expose the expected stick axes. Start/Options remains reserved for menus. No native Steamworks integration or direct Steam Controller HID protocol is included. Verify real Steam Controller and Steam Deck hardware separately.
