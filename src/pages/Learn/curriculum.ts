export interface CurriculumTopic {
  id: string
  title: string
  paragraphs: string[]
  demo?:
    | 'orientation-3d'
    | 'rotation-explorer'
    | 'air-roll-comparison'
    | 'simple-air-roll'
    | 'brain-lesson'
}

export const CURRICULUM: CurriculumTopic[] = [
  {
    id: 'intro',
    title: 'Introduction to three-dimensional vehicle control',
    paragraphs: [
      "In Rocket League, your car can point in any direction in three-dimensional space, not just forward/back and left/right like a normal car, but also upside-down, sideways, or anywhere in between. Aerial control means learning which stick input rotates your car's nose toward where you want it to point, regardless of your current orientation.",
      'This section breaks that single skill down into its geometric parts: pitch, yaw, and roll; local vs. world coordinate systems; and the specific orientations that confuse most players. Start with the simulators below; a full 3D explorer ties everything together at the end, once the geometry makes sense in words and in 2D.',
    ],
  },
  {
    id: 'simple-simulator',
    title: "The stick and the car's orientation",
    paragraphs: [
      'Before reading further, try this: pick a direction for the Air Roll, pick where you want the nose to point, then move the slider to rotate the car. Watch how the recommended stick input changes as the car rotates, nothing to read, just to observe.',
    ],
    demo: 'simple-air-roll',
  },
  {
    id: 'brain-and-orientation',
    title: 'Why your brain struggles',
    paragraphs: [
      "Understanding the geometry is the first step. Understanding why it's hard to execute automatically, even once you know it by heart, is the second.",
    ],
    demo: 'brain-lesson',
  },
  {
    id: 'pitch',
    title: 'Pitch',
    paragraphs: [
      "Pitch rotates the nose up or down, around the car's own left-right axis, think of nodding your head yes. On the ground, pushing the stick forward pitches the nose down and backward pitches it up. In the air, the same stick movement always pitches around the car's own current right axis, which only matches the camera's left-right axis when the car is upright.",
    ],
  },
  {
    id: 'yaw',
    title: 'Yaw',
    paragraphs: [
      "Yaw rotates the nose left or right, around the car's own up axis, think of shaking your head no. On the ground this is how you steer; in the air, full yaw input with no pitch or roll just spins the car flat, which rarely matters on its own but becomes relevant once you combine it with pitch for diagonal corrections.",
    ],
  },
  {
    id: 'roll',
    title: 'Roll',
    paragraphs: [
      "Roll rotates the car around its own forward axis, like rolling barrel-style, the nose keeps pointing the same direction while the roof swings around to face a different way. Roll is what takes a car from upright to upside-down or onto its side without changing which way it's facing, and it's the axis most players have the least ground-driving intuition for, since cars don't roll while driving on the ground.",
    ],
  },
  {
    id: 'local-coordinates',
    title: 'Local coordinate systems',
    paragraphs: [
      '"Local" axes are defined relative to the car itself: forward is always out the windshield, up is always out the roof, right is always out the passenger door, regardless of how the car is currently oriented in the world. When the car rolls upside-down, its local "up" now points toward the ground; the axis didn\'t move, the car did. All of a car\'s rotations (pitch/yaw/roll) are rotations around its own local axes.',
    ],
  },
  {
    id: 'world-coordinates',
    title: 'World coordinate systems',
    paragraphs: [
      '"World" axes never change: world-up always points toward the sky, world-right is always a fixed direction, no matter how any car in the arena is oriented. Training exercises describe their target as a world-space direction (e.g. "point your nose toward world-up"): the whole challenge of aerial control is converting that fixed world-space goal into the right local-space (stick) input for your car\'s current orientation.',
    ],
  },
  {
    id: 'camera-coordinates',
    title: 'Camera coordinate systems',
    paragraphs: [
      'The in-game camera has its own up/right axes, which usually (but not always) match world-space directions. With a fixed rear camera behind an upright car, camera-up matches world-up and camera-right matches world-right, so "point up on screen" and "point toward world-up" mean the same thing. Once the camera rotates (behind a sideways or spinning car, or during free-look), screen-space and world-space targets diverge, which is why Training\'s earliest difficulty tiers deliberately keep the camera fixed.',
    ],
  },
  {
    id: 'normal-orientation',
    title: 'Normal vehicle orientation',
    paragraphs: [
      '"Upright" or "normal" orientation means the car\'s local axes line up with world axes: local-up matches world-up, local-forward matches world-forward. In this orientation, stick input and target direction match intuitively (push up to go up, left to go left), which is why it\'s the easiest case and the starting point for every difficulty tier.',
    ],
  },
  {
    id: 'upside-down',
    title: 'Upside-down orientation',
    paragraphs: [
      'After a 180° roll, the car\'s local-up now points toward world-down (and local-right has flipped too). This is the classic case that confuses players: to point the nose toward world-up, you now have to push the stick down, because "down" in stick-space is the direction that was "up" before the roll. Nothing about the underlying math changes: only which world direction your local axes currently point toward.',
    ],
  },
  {
    id: 'left-side',
    title: 'Left-side orientation',
    paragraphs: [
      "After rolling roughly 90° one way, the car's local-up points toward a world-side direction instead of world-up or world-down. Reaching a given world-space target now requires a diagonal-feeling stick input corresponding to whichever local axis currently points that way; this is the intermediate case between upright and upside-down, and usually the hardest for players to reason about verbally even once they can execute it.",
    ],
  },
  {
    id: 'right-side',
    title: 'Right-side orientation',
    paragraphs: [
      "The mirror image of a left-side roll: local-up points toward the opposite world-side direction. If one side consistently takes longer or feels less accurate than the other in Training, that's worth practicing deliberately; Progress's accuracy-by-roll-angle breakdown can help you spot that kind of asymmetry.",
    ],
  },
  {
    id: 'intermediate-orientations',
    title: 'Intermediate orientations',
    paragraphs: [
      'Real aerials rarely land on exact 0°/90°/180°/270° rolls; most of the time your car is at some arbitrary angle in between. The underlying math (projecting the target onto the plane perpendicular to your nose, then reading off the angle) works identically at any angle; the named orientations above are just convenient checkpoints for building intuition before training against truly arbitrary angles.',
      'Try the explorer below: drag the roll dial to any angle and watch the recommended input change continuously, not in jumps.',
    ],
    demo: 'rotation-explorer',
  },
  {
    id: 'air-roll-left',
    title: 'Directional Air Roll Left',
    paragraphs: [
      "Directional Air Roll Left holds full roll-left while simultaneously applying pitch (and/or yaw), rather than yawing flat, the car corrects its orientation while also rolling continuously in one direction. Mechanically, this works because roll damping never turns off, but pitch/yaw damping disables at full stick deflection, so a full roll input doesn't fight your pitch correction the way it would at partial deflection.",
    ],
  },
  {
    id: 'air-roll-right',
    title: 'Directional Air Roll Right',
    paragraphs: [
      'Directional Air Roll Right is the mirror of Air Roll Left: same mechanism, opposite roll direction. Most players are noticeably better at one than the other purely from practice asymmetry, not because the mechanics differ; Progress\'s accuracy-by-roll-angle breakdown can help reveal that kind of asymmetry even though it isn\'t labeled "left"/"right" directly.',
    ],
    demo: 'air-roll-comparison',
  },
  {
    id: 'continuous-corrections',
    title: 'Continuous directional corrections',
    paragraphs: [
      "Once your car is actually rotating (not just sitting at a fixed orientation), the correct stick input keeps changing as your orientation changes: you're not aiming at a fixed answer, you're continuously re-aiming. Today's Training only covers the static-orientation case; continuous, dynamic orientation training is a planned next step, not yet built.",
    ],
  },
  {
    id: 'visuomotor-learning',
    title: 'Visuomotor learning and muscle memory',
    paragraphs: [
      "The goal of isolated drilling isn't to memorize \"90° roll means push left\" as a fact: it's to build a fast, automatic visual-to-motor mapping that generalizes to orientations you've never specifically drilled. This is a well-established motor-learning principle (part-task training, deliberate practice). What's unproven is whether this specific drill transfers to live Rocket League aerials; that's this product's own hypothesis, not a settled fact, which is why Training treats reaction time as a personal trend over time, not an absolute skill score.",
    ],
  },
  {
    id: 'angular-momentum',
    title: 'Angular momentum and inertia',
    paragraphs: [
      "Once a car is rotating, it keeps rotating unless you actively counter it: there's no built-in resistance bringing it back to a stop the way a car settles on the ground. This is why overshooting a correction is common in the air: the input that was correct an instant ago may now need to reverse, not just stop, to avoid spinning past your target.",
    ],
  },
  {
    id: 'boost-movement',
    title: 'Boost and movement through three-dimensional space',
    paragraphs: [
      'Boost accelerates the car along its current local-forward direction, so the same orientation skills that aim your nose also aim your boost: an aerial isn\'t just "point and hope," it\'s continuously re-aiming your forward axis toward where you want to go while boost converts that aim into actual movement. This ties orientation control back to the actual goal: reaching the ball.',
      'Now that the geometry makes sense in words and in 2D, the explorer below puts it in 3D: manually rotate the vehicle, change the camera, and see how the recommended stick input changes in the same space Training actually uses.',
    ],
    demo: 'orientation-3d',
  },
]
