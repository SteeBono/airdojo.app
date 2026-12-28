# Game UI architecture

AirDojo uses a hybrid interface: React DOM for menus and overlays, React Three Fiber for scenes, and RocketSim WASM for authoritative simulation. The DOM UI does not own a physics world or mount a WebGL renderer. Pages compose shared UI with their own feature state and, where needed, a 3D scene.

## Ownership and folders

| Path                                         | Responsibility                                                                                 |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `src/routes.tsx`                             | Route composition and recovery entry point                                                     |
| `src/pages/`                                 | Route-specific UI and training orchestration                                                   |
| `src/ui/shell/`                              | Persistent `GameLayout`, header, footer and screen wrapper                                     |
| `src/ui/components/`                         | Reusable native buttons, links, stepper, controller glyph and dialog                           |
| `src/ui/components/fields/`                  | Slider/toggle rows, slider arithmetic and optional contextual setting descriptions             |
| `src/ui/navigation/`                         | Input-family tracking, keyboard/controller menu navigation, focus mechanics and practice links |
| `src/ui/settings/`                           | Shared `SettingsPanel` and its seven domain sections                                           |
| `src/ui/session/`                            | Pause-menu presentation and shared simulation speed control                                    |
| `src/ui/hud/`                                | Shared rendering performance readout                                                           |
| `src/ui/audio/`                              | Delegated menu sound handling                                                                  |
| `src/ui/platform/`                           | Fullscreen, installation and update UI                                                         |
| `src/ui/theme/`                              | CSS modules, imported in a defined cascade order by `game-menu.css`                            |
| `src/input/`                                 | Gameplay input acquisition, mappings, focus/release gate and pause actions                     |
| `src/state/`                                 | Persisted settings and transient session UI state                                              |
| `src/three/`, `src/vehicle/`, `src/physics/` | Presentation, world lifecycle and authoritative simulation                                     |

Keep route-specific presentation in its page. Shared DOM UI must not import pages or runtime 3D/physics modules directly. Type-only presentation telemetry contracts are allowed. The settings route and pause overlay use the same `SettingsPanel`; do not duplicate settings or their store. `SessionPauseMenu` receives callbacks and mode-specific children from `PracticePage` instead of owning training state.

## Lifecycle and Canvas

Home, Play, Arena selection, Rings selection, Progress, Settings and Credits are DOM-only screens. Garage owns a visual-only `GameCanvas`, capped at 30 FPS (or a lower user limit), with no physics world. The final Learn lesson owns its interactive orientation scene. Practice and Dev own their game scenes; entering Practice normally starts after scene preparation, without forcing a pause. Losing browser focus still pauses gameplay. Opening in-game Settings does not replace the game route or unmount its scene.

Home and Recovery are eager; other pages load through route-local Suspense boundaries. Practice additionally imports only the selected mode. Production startup still downloads the full offline package. Gameplay warmup is deferred to Practice/Dev, while Garage loads its own visual resources and Learn lazily imports its final 3D demonstration.

The menu shell starts gamepad acquisition and owns the navigation and audio subscriptions. Hooks clean up their event listeners on unmount or scope changes. The recovery route is separate from the shell. PWA updates are offered from Home, not during a training session.

`GameCanvas` applies rendering settings, context recovery and frame pacing. `RenderFrameLimiter` owns the final main-scene draw; the physics tick rate stays independent of the selected cap. A paused scene can still render; the DOM overlay itself needs no extra Canvas. Changing render resolution or adaptive DPR affects the 3D drawing buffer, not the DOM interface.

## Navigation contract

`useMenuNavigation` connects the gamepad snapshot and browser keyboard/pointer events to the shared DOM focus engine in `menuFocus.ts`. `menuNavigation.ts` contains pure spatial and row-selection math; `keyboardMenuNavigation.ts` maps directional keys. The gameplay input gate remains separate. Menu focus is based on actual native focusable controls and their DOM bounds.

- `data-menu-navigation-root`: app shell focus root.
- `data-menu-spatial`: directional navigation scope.
- `data-pad-primary`: preferred focus target; dialogs and Resume have higher priority.
- `data-pad-tabs`: shoulder-button tab navigation.
- `data-pad-adjust`: horizontal value adjustment (stepper).
- `data-pad-scroll`: scrollable panels.
- `data-pad-dialog`, `data-pad-capture`, `data-pad-result`, `data-gameplay-blocked`: exclusive/special input scopes.

Settings use vertical row navigation to avoid skipping full-width toggles; binding rows preserve the selected column. Left/right changes slider or stepper values, up/down moves between settings. Native links and buttons retain click, focus and accessibility semantics. The release gate prevents a held confirmation from becoming gameplay input.

## Styling

`src/index.css` imports Tailwind and `src/ui/theme/game-menu.css`. The latter imports shell, play, garage, gameplay, dark-controls, settings, buttons, learn, progress-results, session-controls, platform and credits in the original order. Do not reorder without checking the cascade. CSS classes, selectors and declarations were preserved in the structural refactor; the compatibility selectors remain until a separate visual cleanup is validated.

## Validation

```sh
npm run check:ui
npm run format:check
npm run lint
npm run test:run
npm run build
npm run test:e2e
```

`check:ui` checks local TypeScript imports, case-insensitive module-name collisions and direct dependencies of shared UI. It is not a replacement for TypeScript, lint or browser tests. In the browser, verify the DOM-only main menu, all Settings sections, pause/settings/resume, controller and keyboard focus, scene changes and PWA behavior. Compare screenshot appearance before and after CSS restructuring. Keep the existing public assets in the working tree.
