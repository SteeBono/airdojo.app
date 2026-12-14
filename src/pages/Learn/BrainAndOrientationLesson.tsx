import { Quaternion } from 'three'
import { ROLL_AXIS } from '@/engine/conventions'
import { fromQuaternion, IDENTITY_ORIENTATION } from '@/engine/orientation'
import { computeRecommendedInput } from '@/engine/targeting'
import type { Orientation, StickInput, TargetDirection } from '@/engine/types'
import { VehicleSilhouette2D } from '@/svg/VehicleSilhouette2D'
import { StickVisualizer } from '@/svg/StickVisualizer'

const TARGET_LEFT: TargetDirection = { kind: 'world-space', vector: [-1, 0, 0] }

function orientationForRoll(rollDeg: number): Orientation {
  return rollDeg === 0
    ? IDENTITY_ORIENTATION
    : fromQuaternion(new Quaternion().setFromAxisAngle(ROLL_AXIS, (rollDeg * Math.PI) / 180))
}

function describeStickIt(stick: StickInput): string {
  if (stick.x > 0.5) return 'Right'
  if (stick.x < -0.5) return 'Left'
  if (stick.y > 0.5) return 'Up'
  if (stick.y < -0.5) return 'Down'
  return 'Center'
}

const ORIENTATION_CARDS = [
  { rollDeg: 0, heading: 'Car upright' },
  { rollDeg: 180, heading: 'Car upside-down' },
  { rollDeg: 270, heading: 'Roof toward left' },
  { rollDeg: 90, heading: 'Roof toward right' },
]

const ROLL_SEQUENCE_DEGREES = [0, 45, 90, 135, 180, 225, 270, 315]

const LOCAL_RULES = [
  {
    arrow: '↓',
    label: 'Stick down',
    description: 'Nose toward the roof side.',
  },
  {
    arrow: '↑',
    label: 'Stick up',
    description: 'Nose toward the wheels side.',
  },
  {
    arrow: '→',
    label: 'Stick right',
    description: "Nose toward the car's right side.",
  },
  {
    arrow: '←',
    label: 'Stick left',
    description: "Nose toward the car's left side.",
  },
]

export function BrainAndOrientationLesson() {
  return (
    <div className="space-y-8 text-sm text-neutral-600">
      <div>
        <p className="text-base text-neutral-700">
          Because your brain is trying to use an automatic response it already learned, but which
          suddenly no longer works.
        </p>
        <p className="mt-3">
          When you play Rocket League normally, your brain has built a direct association between
          what it sees on screen and the movement of your thumb. You don&apos;t even have to think
          about it.
        </p>
        <p className="mt-3">
          But when the car is rotated, a conflict arises between{' '}
          <strong className="text-neutral-800">visual perception and muscle memory</strong>.
        </p>
      </div>

      <div>
        <h3 className="text-base font-semibold text-neutral-800">What happens in your head</h3>
        <p className="mt-2">Imagine you want to move the car&apos;s nose to the left.</p>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {ORIENTATION_CARDS.map(({ rollDeg, heading }) => {
            const orientation = orientationForRoll(rollDeg)
            const recommended = computeRecommendedInput(orientation, TARGET_LEFT)
            return (
              <div
                key={rollDeg}
                className="flex flex-col items-center gap-2 rounded-lg border border-neutral-200 p-3"
              >
                <span className="text-xs tabular-nums text-neutral-500">{rollDeg}°</span>
                <VehicleSilhouette2D orientation={orientation} size={80} />
                <StickVisualizer x={0} y={0} ghost={recommended} size={64} />
                <div className="text-center text-xs">
                  <strong className="block text-neutral-800">{heading}</strong>
                  <span>
                    Stick: <b>{describeStickIt(recommended)}</b>
                  </span>
                </div>
              </div>
            )
          })}
        </div>

        <p className="mt-3 text-xs text-neutral-500">
          Rear view, along the car&apos;s longitudinal axis. In all four cases you want to achieve
          exactly the same result (nose to the left), but you have to make four different thumb
          movements.
        </p>

        <p className="mt-4">When the car is rotated, your brain has to:</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Interpret the car&apos;s orientation.</li>
          <li>Identify where the roof and wheels are.</li>
          <li>Figure out which direction it wants to point the nose.</li>
          <li>Transform that direction into the car&apos;s frame of reference.</li>
          <li>Move the thumb correctly.</li>
        </ol>
        <p className="mt-2">All of this while the car keeps flying.</p>
      </div>

      <div>
        <h3 className="text-base font-semibold text-neutral-800">
          Why do you still get it wrong even when you know the theory?
        </h3>
        <p className="mt-2">
          Because there&apos;s a difference between declarative knowledge and procedural knowledge.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4">
            <h4 className="font-medium text-neutral-800">Declarative knowledge</h4>
            <p className="mt-1">
              You know that, with the car upside-down, you have to reverse the inputs.
            </p>
          </div>
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4">
            <h4 className="font-medium text-neutral-800">Procedural knowledge</h4>
            <p className="mt-1">You reverse the inputs without even thinking about it.</p>
          </div>
        </div>
        <p className="mt-3">
          Right now you have the first, but you still need to develop the second.
        </p>
        <p className="mt-2">
          What&apos;s more, when you get a correction wrong, the car&apos;s orientation changes even
          further. You then have to work out a new position, often panicking and making another
          wrong input. This creates a cascade of errors.
        </p>
      </div>

      <div>
        <h3 className="text-base font-semibold text-neutral-800">
          The Directional Air Roll is even harder
        </h3>
        <div className="mt-3 flex gap-3 overflow-x-auto rounded-lg border border-neutral-200 p-4">
          {ROLL_SEQUENCE_DEGREES.map((deg) => (
            <div key={deg} className="flex shrink-0 flex-col items-center gap-1">
              <VehicleSilhouette2D orientation={orientationForRoll(deg)} size={48} />
              <span className="text-xs tabular-nums text-neutral-500">{deg}°</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-neutral-500">
          During an Air Roll the frame of reference keeps changing continuously.
        </p>
        <p className="mt-3">
          You don&apos;t even have time to finish reasoning it out before the car already has a
          different orientation.
        </p>
        <p className="mt-2">
          That&apos;s why slowing the game down is so useful: it gives your brain the time it needs
          to build these new associations.
        </p>
      </div>

      <div>
        <h3 className="text-base font-semibold text-neutral-800">A mental trick worth trying</h3>
        <p className="mt-2">
          Instead of focusing on the left and right of the screen, focus on the{' '}
          <strong className="text-neutral-800">car&apos;s roof.</strong>
        </p>
        <p className="mt-2">
          Regardless of the rotation, in the car&apos;s local frame of reference:
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {LOCAL_RULES.map((rule) => (
            <div key={rule.label} className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-neutral-200 text-xl font-bold">
                {rule.arrow}
              </span>
              <p>
                <strong className="block text-neutral-800">{rule.label}</strong>
                {rule.description}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3">
          These four rules never change, in the car&apos;s local frame of reference.
        </p>
        <p className="mt-2 text-xs text-neutral-500">
          The arrows describe the nose&apos;s initial correction, not the car&apos;s immediate
          movement through space. The model is geometric and doesn&apos;t include inertia or aerial
          physics.
        </p>
        <p className="mt-3">
          Try training yourself by watching the roof as your visual reference point.
        </p>
        <p className="mt-2">
          With repetition, your brain will learn to perform the spatial transformation
          automatically, without you having to consciously reason through it.
        </p>
        <aside className="mt-4 border-l-2 border-neutral-400 py-1 pl-4 text-neutral-700 italic">
          You&apos;re not just training reflex speed. You&apos;re training visuomotor coordination
          and the ability to interpret three-dimensional space. And that&apos;s exactly what makes
          Rocket League such a mechanically complex game.
        </aside>
      </div>
    </div>
  )
}
