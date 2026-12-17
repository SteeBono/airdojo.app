// Standard Gamepad API only: the app's input polling, gates, bindings, and WASM remain in the path.
export type DrivingSegment = {
  untilMs: number
  label: string
  buttons: number[]
  axes: [number, number, number, number]
}

// A reproducible workload, not a bot that promises a specific shot or collision.
// D-pad actions use the game's ordinary Free Play ball tools.
export const DRIVING_SCRIPT: DrivingSegment[] = [
  { untilMs: 400, label: 'neutral', buttons: [], axes: [0, 0, 0, 0] },
  { untilMs: 750, label: 'ball in front', buttons: [13], axes: [0, 0, 0, 0] },
  { untilMs: 1000, label: 'release', buttons: [], axes: [0, 0, 0, 0] },
  { untilMs: 3500, label: 'accelerate and boost', buttons: [7, 1], axes: [0, 0, 0, 0] },
  { untilMs: 5000, label: 'turn and powerslide', buttons: [7, 4], axes: [0.9, 0, 0, 0] },
  { untilMs: 6200, label: 'reverse and steer', buttons: [6], axes: [-0.8, 0, 0, 0] },
  { untilMs: 6500, label: 'launch ball', buttons: [15], axes: [0, 0, 0, 0] },
  { untilMs: 6800, label: 'release', buttons: [], axes: [0, 0, 0, 0] },
  { untilMs: 7150, label: 'jump and boost', buttons: [0, 1], axes: [0, 0, 0, 0] },
  { untilMs: 7550, label: 'pitch and boost', buttons: [1], axes: [0, 0.8, 0, 0] },
  { untilMs: 7900, label: 'second jump', buttons: [0, 1], axes: [0, 0, 0, 0] },
  { untilMs: 10500, label: 'aerial rotation and boost', buttons: [1, 5], axes: [0.45, 0.65, 0, 0] },
  { untilMs: 12500, label: 'camera swivel', buttons: [], axes: [0, 0, 0.9, -0.5] },
  { untilMs: 12850, label: 'toggle ball camera', buttons: [3], axes: [0, 0, 0, 0] },
  { untilMs: 13200, label: 'release', buttons: [], axes: [0, 0, 0, 0] },
  { untilMs: 16000, label: 'boost and turn', buttons: [7, 1], axes: [-0.75, 0, 0, 0] },
  { untilMs: 16350, label: 'ball pass', buttons: [14], axes: [0, 0, 0, 0] },
  { untilMs: 16650, label: 'release', buttons: [], axes: [0, 0, 0, 0] },
  { untilMs: 19000, label: 'drive and camera swivel', buttons: [7, 1], axes: [0.45, 0, -0.6, 0.4] },
  { untilMs: 20000, label: 'coast', buttons: [], axes: [0, 0, 0, 0] },
]
