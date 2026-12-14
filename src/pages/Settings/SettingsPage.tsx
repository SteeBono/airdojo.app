import { ConfirmActionDialog } from '@/components/ConfirmActionDialog'
import { controllerShoulders, useControllerId } from '@/input/gamepadIdentity'
import { Suspense, useEffect, useRef, useState } from 'react'
import { STANDARD_BUTTON_LABELS, type LogicalButtonAction } from '@/input/bindings'
import {
  useSettingsStore,
  type AudioSettings,
  type CameraSettings,
  type ControlSettings,
  type EnvironmentQuality,
  type PracticeSettings,
  type VehicleModelId,
} from '@/state/settingsStore'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import {
  VEHICLE_AVAILABLE_SKINS,
  VEHICLE_COLORS,
  VEHICLE_SPECIAL_SKINS,
  type VehicleSkin,
} from '@/constants/vehicleSkins'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import { Vehicle } from '@/three/Vehicle'
import { useGamepad } from '@/input/gamepad'
import { applyStickResponse, type DeadzoneMode } from '@/input/controlResponse'
import { StickVisualizer } from '@/svg/StickVisualizer'

const BUTTON_ACTIONS: {
  action: LogicalButtonAction
  label: string
}[] = [
  { action: 'rollLeft', label: 'Air Roll Left' },
  { action: 'rollRight', label: 'Air Roll Right' },
  { action: 'powerslide', label: 'Powerslide' },
  { action: 'freeAirRoll', label: 'Free Air Roll' },
  { action: 'accelerate', label: 'Accelerate' },
  { action: 'boost', label: 'Boost' },
  { action: 'reverse', label: 'Reverse' },
  { action: 'jump', label: 'Jump' },
  { action: 'reset', label: 'Restart / Reset' },
  { action: 'respawn', label: 'Manual Respawn' },
  { action: 'rearView', label: 'Rear View' },
  { action: 'ballCam', label: 'Ball Camera (Arena / Kickoff)' },
  { action: 'ballOnRoof', label: 'Free Play: Ball on Roof' },
  { action: 'ballInFront', label: 'Free Play: Ball in Front' },
  { action: 'ballPass', label: 'Free Play: Pass Ball' },
  { action: 'ballLaunch', label: 'Free Play: Launch Ball' },
]

const VEHICLE_MODEL_OPTIONS: { value: VehicleModelId; label: string }[] = [
  { value: 'brixen', label: 'Brixen' },
  { value: 'ryvex', label: 'Ryvex' },
  { value: 'procedural', label: 'Procedural (placeholder)' },
]

const SECTIONS = [
  { id: 'controls', label: 'Controls' },
  { id: 'camera', label: 'Camera' },
  { id: 'vehicle', label: 'Vehicle' },
  { id: 'practice', label: 'Practice' },
  { id: 'environment', label: 'Environment' },
  { id: 'audio', label: 'Audio' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

const ENVIRONMENT_QUALITY_OPTIONS: {
  value: EnvironmentQuality
  label: string
  description: string
}[] = [
  {
    value: 'minimal',
    label: 'Minimal',
    description: 'Sky and grid only: the essential orientation cues, lowest rendering cost.',
  },
  {
    value: 'standard',
    label: 'Standard',
    description: 'Adds atmospheric fog and distant landmarks.',
  },
  {
    value: 'enhanced',
    label: 'Enhanced',
    description: 'Adds ground contact shadows.',
  },
]

function SectionHeading({ title, description }: { title: string; description?: string }) {
  return (
    <div>
      <h2 className="text-sm font-medium text-neutral-700">{title}</h2>
      {description && <p className="mt-1 text-sm text-neutral-500">{description}</p>}
    </div>
  )
}

interface SliderRowProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  format?: (value: number) => string
  onChange: (value: number) => void
}

function SliderRow({ label, value, min, max, step, format, onChange }: SliderRowProps) {
  return (
    <label className="block py-2">
      <span className="text-sm text-neutral-700">
        {label}: {format ? format(value) : value.toFixed(2)}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full"
      />
    </label>
  )
}

interface ToggleRowProps {
  label: string
  description?: string
  checked: boolean
  onChange: (checked: boolean) => void
}

function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div>
        <span className="text-sm text-neutral-700">{label}</span>
        {description && <p className="text-xs text-neutral-500">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? 'bg-neutral-900' : 'bg-neutral-300'
        }`}
      >
        <span
          className={`pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  )
}

function VehiclePreview() {
  const vehicleModel = useSettingsStore((s) => s.vehicleModel)
  const reducedMotion = useSettingsStore((s) => s.reducedMotion)

  return (
    <div className="relative h-64 w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100">
      <Canvas
        camera={{
          position: [4, 2.5, 5],
          fov: 40,
        }}
        dpr={[1, 1.5]}
      >
        <ambientLight intensity={1.5} />

        <directionalLight position={[5, 5, 5]} intensity={3} />

        <directionalLight position={[-5, 3, -5]} intensity={1.5} />

        <Suspense fallback={null}>
          <Vehicle modelId={vehicleModel} orientation={IDENTITY_ORIENTATION} />
        </Suspense>

        <OrbitControls
          autoRotate={!reducedMotion}
          autoRotateSpeed={1.5}
          enablePan={false}
          enableZoom={false}
          minPolarAngle={Math.PI / 6}
          maxPolarAngle={Math.PI / 2}
          target={[0, 0.2, 0]}
        />
      </Canvas>

      <span className="pointer-events-none absolute bottom-3 left-0 right-0 text-center text-xs text-neutral-500">
        Drag to rotate
      </span>
    </div>
  )
}

function VehicleModelControl() {
  const vehicleModel = useSettingsStore((s) => s.vehicleModel)
  const setVehicleModel = useSettingsStore((s) => s.setVehicleModel)
  return (
    <fieldset>
      <legend className="text-sm font-medium text-neutral-700">Vehicle model</legend>
      <p className="mt-1 text-sm text-neutral-500">
        Choose a visual vehicle model. All models use the same physical hitbox.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {VEHICLE_MODEL_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => setVehicleModel(option.value)}
            aria-pressed={vehicleModel === option.value}
            className={`rounded-md border px-3 py-1.5 text-sm ${
              vehicleModel === option.value
                ? 'border-neutral-900 bg-neutral-900 text-white'
                : 'border-neutral-300 text-neutral-700'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function VehicleSkinControl() {
  const vehicleModel = useSettingsStore((s) => s.vehicleModel)
  const vehicleSkin = useSettingsStore((s) => s.vehicleSkin)
  const setVehicleSkin = useSettingsStore((s) => s.setVehicleSkin)

  const availableSkins: readonly VehicleSkin[] = VEHICLE_AVAILABLE_SKINS[vehicleModel]

  if (!availableSkins.length) return null

  const standardColors = Object.entries(VEHICLE_COLORS).filter(([id]) =>
    availableSkins.includes(id as VehicleSkin),
  )

  const specialSkins = Object.entries(VEHICLE_SPECIAL_SKINS).filter(([id]) =>
    availableSkins.includes(id as VehicleSkin),
  )

  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="text-sm font-medium text-neutral-700">Standard colors</legend>

        <div className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-6">
          {standardColors.map(([id, hex]) => {
            const skin = id as VehicleSkin
            const selected = vehicleSkin === skin

            return (
              <button
                key={skin}
                type="button"
                title={skin}
                aria-label={`Select ${skin}`}
                aria-pressed={selected}
                onClick={() => setVehicleSkin(skin)}
                className={`flex flex-col items-center gap-2 rounded-xl border-2 p-2 transition-all ${
                  selected
                    ? 'border-neutral-900 bg-neutral-100'
                    : 'border-transparent hover:bg-neutral-50'
                }`}
              >
                <span
                  className="flex aspect-square w-full max-w-14 items-center justify-center rounded-lg border border-black/10 text-xl font-bold text-white shadow-sm"
                  style={{
                    backgroundColor: hex,
                    textShadow: '0 1px 3px #0008',
                  }}
                >
                  {selected && '✓'}
                </span>

                <span className="text-xs capitalize text-neutral-700">{skin}</span>
              </button>
            )
          })}
        </div>
      </fieldset>

      {specialSkins.length > 0 && (
        <fieldset>
          <legend className="text-sm font-medium text-neutral-700">Special skins</legend>

          <p className="mt-1 text-sm text-neutral-500">
            Unique vehicle designs and custom liveries.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {specialSkins.map(([id, config]) => {
              const skin = id as VehicleSkin
              const selected = vehicleSkin === skin

              return (
                <button
                  key={skin}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setVehicleSkin(skin)}
                  className={`overflow-hidden rounded-xl border-2 p-2 transition-all ${
                    selected
                      ? 'border-neutral-900 bg-neutral-100'
                      : 'border-neutral-200 hover:bg-neutral-50'
                  }`}
                >
                  <div
                    className="relative flex h-20 items-center justify-center rounded-lg"
                    style={{
                      background: `linear-gradient(135deg, ${config.colors.join(', ')})`,
                    }}
                  >
                    {selected && (
                      <span className="rounded-full bg-black/50 px-2 py-1 text-sm text-white">
                        ✓
                      </span>
                    )}
                  </div>

                  <span className="mt-2 block text-sm font-medium text-neutral-700">
                    {config.label}
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>
      )}
    </div>
  )
}

interface BindingRowProps {
  action: LogicalButtonAction
  label: string
  listening: boolean
  onListen: () => void
}

function ButtonBindingRow({ action, label, listening, onListen }: BindingRowProps) {
  const buttonIndex = useSettingsStore((s) => s.bindings.buttons[action])
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <span className="text-sm text-neutral-700">{label}</span>
      <button
        type="button"
        data-pad-capture={listening ? 'true' : undefined}
        onClick={onListen}
        className={`min-w-32 rounded-md border px-3 py-1.5 text-sm ${listening ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-neutral-300'}`}
      >
        {listening
          ? 'Press a button…'
          : (STANDARD_BUTTON_LABELS[buttonIndex] ?? `Button ${buttonIndex}`)}
      </button>
    </div>
  )
}

function formatKeyLabel(key: string): string {
  if (key === ' ') return 'Space'
  return key.length === 1 ? key.toUpperCase() : key
}

function KeyboardBindingRow({ action, label, listening, onListen }: BindingRowProps) {
  const keyBinding = useSettingsStore((s) => s.bindings.keyboardButtons[action])
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <span className="text-sm text-neutral-700">{label}</span>
      <button
        type="button"
        data-pad-capture={listening ? 'true' : undefined}
        onClick={onListen}
        className={`min-w-32 rounded-md border px-3 py-1.5 text-sm ${listening ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-neutral-300'}`}
      >
        {listening ? 'Press a key…' : formatKeyLabel(keyBinding)}
      </button>
    </div>
  )
}

function VehicleSection() {
  return (
    <section>
      <SectionHeading
        title="Vehicle customization"
        description="Choose your vehicle and customize its appearance. Visual customization does not affect vehicle physics."
      />

      <div className="mt-4 space-y-6">
        <VehiclePreview />

        <VehicleModelControl />

        <VehicleSkinControl />
      </div>
    </section>
  )
}

function ControlsSection() {
  const bindings = useSettingsStore((s) => s.bindings)
  const setButtonBinding = useSettingsStore((s) => s.setButtonBinding)
  const setKeyboardBinding = useSettingsStore((s) => s.setKeyboardBinding)
  const [capture, setCapture] = useState<{
    kind: 'gamepad' | 'keyboard'
    action: LogicalButtonAction
  } | null>(null)
  const armed = useRef(false)
  const begin = (kind: 'gamepad' | 'keyboard', action: LogicalButtonAction) => {
    armed.current = false
    setCapture((previous) =>
      previous?.kind === kind && previous.action === action ? null : { kind, action },
    )
  }
  const deadzone = useSettingsStore((s) => s.deadzone)
  const snapshot = useGamepad(bindings, deadzone)
  useEffect(() => {
    if (!capture) return
    if (!snapshot.rawButtonsPressed.some(Boolean)) {
      armed.current = true
      return
    }
    if (!armed.current) return
    // Start/Options is reserved for menus; it cancels capture rather than binding.
    if (snapshot.rawButtonsPressed[9]) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to external gamepad hardware input, not own props/state
      setCapture(null)
      return
    }
    if (capture.kind !== 'gamepad') return
    const index = snapshot.rawButtonsPressed.findIndex(Boolean)
    if (index >= 0) {
      setButtonBinding(capture.action, index)
      setCapture(null)
    }
  }, [capture, snapshot, setButtonBinding])
  useEffect(() => {
    if (!capture) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.repeat) return
      if (event.key === 'Escape') {
        event.preventDefault()
        setCapture(null)
        return
      }
      if (capture.kind !== 'keyboard') return
      event.preventDefault()
      setKeyboardBinding(capture.action, event.key)
      setCapture(null)
    }
    const handlePointer = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('[data-pad-capture="true"]'))
        setCapture(null)
    }
    window.addEventListener('keydown', handleKey)
    window.addEventListener('pointerdown', handlePointer)
    return () => {
      window.removeEventListener('keydown', handleKey)
      window.removeEventListener('pointerdown', handlePointer)
    }
  }, [capture, setKeyboardBinding])
  const setDeadzone = useSettingsStore((s) => s.setDeadzone)
  const stick = useSettingsStore((s) => s.bindings.stick)
  const setStickSide = useSettingsStore((s) => s.setStickSide)
  const controlSettings = useSettingsStore((s) => s.controlSettings)
  const setControlSetting = useSettingsStore((s) => s.setControlSetting)

  const previewStick = snapshot.rawStick
    ? applyStickResponse(snapshot.rawStick, deadzone, controlSettings.deadzoneMode)
    : snapshot.stick
  const setNumeric =
    <K extends keyof ControlSettings>(key: K) =>
    (value: number) =>
      setControlSetting(key, value as ControlSettings[K])

  return (
    <>
      <section>
        <SectionHeading
          title="Controller"
          description={
            snapshot.connected
              ? `Connected: ${snapshot.id}`
              : 'No gamepad detected; keyboard fallback is active elsewhere.'
          }
        />

        <div className="mt-4 flex items-start gap-6">
          <StickVisualizer x={previewStick.x} y={previewStick.y} deadzone={deadzone} />
          <div className="flex-1 space-y-1">
            <SliderRow
              label="Controller Deadzone"
              value={deadzone}
              min={0}
              max={0.5}
              step={0.01}
              onChange={setDeadzone}
            />
            <div className="space-y-2 py-2">
              <label className="flex items-center justify-between gap-2 text-sm">
                <span>Stick response</span>
                <select
                  className="rounded border px-2 py-1"
                  value={controlSettings.deadzoneMode}
                  onChange={(e) =>
                    setControlSetting('deadzoneMode', e.target.value as DeadzoneMode)
                  }
                >
                  <option value="axial">Axial (rescaled)</option>
                  <option value="radial">Radial (rescaled)</option>
                </select>
              </label>
              <ToggleRow
                label="Analog throttle / brake"
                checked={controlSettings.analogThrottle}
                description="Use the full trigger travel. Disable to compare with the original digital controls."
                onChange={(value) => setControlSetting('analogThrottle', value)}
              />
              {snapshot.analogThrottle && (
                <p className="text-xs text-neutral-500">
                  R2 / accelerate: {Math.round(snapshot.analogThrottle.accelerate * 100)}% · L2 /
                  reverse: {Math.round(snapshot.analogThrottle.reverse * 100)}%
                </p>
              )}
              <p className="text-xs text-neutral-500">
                Stick response affects driving only. Rescaling also changes the effective physical
                stick threshold for directional dodges; native dodge settings remain unchanged.
              </p>
            </div>
            <SliderRow
              label="Steering Sensitivity"
              value={controlSettings.steeringSensitivity}
              min={0.5}
              max={2}
              step={0.05}
              onChange={setNumeric('steeringSensitivity')}
            />
            <SliderRow
              label="Aerial Sensitivity"
              value={controlSettings.aerialSensitivity}
              min={0.5}
              max={2}
              step={0.05}
              onChange={setNumeric('aerialSensitivity')}
            />
            <SliderRow
              label="Dodge Deadzone"
              value={controlSettings.dodgeDeadzone}
              min={0}
              max={1}
              step={0.05}
              onChange={setNumeric('dodgeDeadzone')}
            />

            <fieldset className="pt-2">
              <legend className="text-sm text-neutral-700">Pitch/yaw stick</legend>
              <div className="mt-1 flex gap-2">
                {(['left', 'right'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setStickSide(side)}
                    aria-pressed={stick === side}
                    className={`rounded-md border px-3 py-1.5 text-sm capitalize ${
                      stick === side
                        ? 'border-neutral-900 bg-neutral-900 text-white'
                        : 'border-neutral-300 text-neutral-700'
                    }`}
                  >
                    {side}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-neutral-500">
                The other stick always drives camera swivel (Camera tab).
              </p>
            </fieldset>
          </div>
        </div>

        <p className="mt-4 text-xs text-neutral-500">
          Select a binding, release the buttons, then press the new button. Start / Options or Esc
          cancels.
        </p>
        <div className="mt-2 divide-y divide-neutral-200">
          {BUTTON_ACTIONS.map(({ action, label }) => (
            <ButtonBindingRow
              key={action}
              action={action}
              label={label}
              listening={capture?.kind === 'gamepad' && capture.action === action}
              onListen={() => begin('gamepad', action)}
            />
          ))}
        </div>
      </section>

      <section className="mt-10">
        <SectionHeading
          title="Keyboard"
          description="Used automatically when no gamepad is connected (WASD/arrows always move the stick)."
        />
        <div className="mt-4 divide-y divide-neutral-200">
          {BUTTON_ACTIONS.map(({ action, label }) => (
            <KeyboardBindingRow
              key={action}
              action={action}
              label={label}
              listening={capture?.kind === 'keyboard' && capture.action === action}
              onListen={() => begin('keyboard', action)}
            />
          ))}
        </div>
      </section>
    </>
  )
}

function CameraSection() {
  const cameraSettings = useSettingsStore((s) => s.cameraSettings)
  const setCameraSetting = useSettingsStore((s) => s.setCameraSetting)

  const setNumeric =
    <K extends keyof CameraSettings>(key: K) =>
    (value: number) =>
      setCameraSetting(key, value as CameraSettings[K])
  const setBool =
    <K extends keyof CameraSettings>(key: K) =>
    (value: boolean) =>
      setCameraSetting(key, value as CameraSettings[K])

  return (
    <section>
      <SectionHeading
        title="Camera"
        description="Rocket League-style third-person camera, used in Practice. Distance/Height use Rocket League's own uu units, so values from your real RL settings carry over directly."
      />
      <div className="mt-4 space-y-1">
        <SliderRow
          label="Field of View"
          value={cameraSettings.fov}
          min={60}
          max={130}
          step={1}
          format={(v) => `${v}°`}
          onChange={setNumeric('fov')}
        />
        <SliderRow
          label="Distance"
          value={cameraSettings.distance}
          min={100}
          max={400}
          step={5}
          format={(v) => `${v} uu`}
          onChange={setNumeric('distance')}
        />
        <SliderRow
          label="Height"
          value={cameraSettings.height}
          min={0}
          max={250}
          step={5}
          format={(v) => `${v} uu`}
          onChange={setNumeric('height')}
        />
        <SliderRow
          label="Angle"
          value={cameraSettings.angle}
          min={-20}
          max={10}
          step={0.5}
          format={(v) => `${v}°`}
          onChange={setNumeric('angle')}
        />
        <SliderRow
          label="Stiffness"
          value={cameraSettings.stiffness}
          min={0}
          max={1}
          step={0.05}
          onChange={setNumeric('stiffness')}
        />
        <SliderRow
          label="Swivel Speed"
          value={cameraSettings.swivelSpeed}
          min={1}
          max={10}
          step={0.5}
          onChange={setNumeric('swivelSpeed')}
        />
        <SliderRow
          label="Transition Speed"
          value={cameraSettings.transitionSpeed}
          min={0.1}
          max={3}
          step={0.1}
          onChange={setNumeric('transitionSpeed')}
        />
        <ToggleRow
          label="Camera Shake"
          checked={cameraSettings.cameraShake}
          onChange={setBool('cameraShake')}
        />
        <ToggleRow
          label="Invert Swivel"
          checked={cameraSettings.invertSwivel}
          onChange={setBool('invertSwivel')}
        />
      </div>
    </section>
  )
}

function PracticeSection() {
  const practiceSettings = useSettingsStore((s) => s.practiceSettings)
  const setPracticeSetting = useSettingsStore((s) => s.setPracticeSetting)

  const setBool =
    <K extends keyof PracticeSettings>(key: K) =>
    (value: boolean) =>
      setPracticeSetting(key, value as PracticeSettings[K])

  return (
    <section>
      <SectionHeading title="Practice" description="Scoped to the Practice page only." />
      <div className="mt-4 space-y-1">
        <ToggleRow
          label="Infinite Boost"
          description="Disables boost consumption without affecting boost acceleration or vehicle physics."
          checked={practiceSettings.infiniteBoost}
          onChange={setBool('infiniteBoost')}
        />
        <ToggleRow
          label="Restore Boost on Respawn"
          checked={practiceSettings.restoreBoostOnRespawn}
          onChange={setBool('restoreBoostOnRespawn')}
        />
        <ToggleRow
          label="Automatic Respawn on Fall (Spatial)"
          checked={practiceSettings.autoRespawnOnFall}
          onChange={setBool('autoRespawnOnFall')}
        />
        <label className="flex items-center justify-between gap-3 py-2 text-sm text-neutral-700">
          <span>Rings: Fall Recovery</span>
          <select
            value={practiceSettings.fallRecoveryMode}
            onChange={(e) =>
              setPracticeSetting(
                'fallRecoveryMode',
                e.target.value as PracticeSettings['fallRecoveryMode'],
              )
            }
            className="rounded-md border border-neutral-300 bg-white px-2 py-1"
          >
            <option value="ask">Ask after falling</option>
            <option value="automatic">Automatic respawn</option>
            <option value="manual">Manual only</option>
          </select>
        </label>
        {practiceSettings.fallRecoveryMode !== 'manual' && (
          <SliderRow
            label="Rings: Fall Recovery Delay"
            value={practiceSettings.fallRecoveryDelaySec}
            min={0}
            max={10}
            step={0.5}
            format={(v) => `${v} s`}
            onChange={(value) => setPracticeSetting('fallRecoveryDelaySec', value)}
          />
        )}
        <ToggleRow
          label="Show Timer"
          checked={practiceSettings.showTimer}
          onChange={setBool('showTimer')}
        />
        <ToggleRow
          label="Show Checkpoints"
          checked={practiceSettings.showCheckpoints}
          onChange={setBool('showCheckpoints')}
        />
        <ToggleRow
          label="Show Trajectory"
          checked={practiceSettings.showTrajectory}
          onChange={setBool('showTrajectory')}
        />
        <SliderRow
          label="Simulation Speed"
          value={practiceSettings.simulationSpeed}
          min={0.25}
          max={2}
          step={0.05}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={(value) => setPracticeSetting('simulationSpeed', value)}
        />
      </div>
    </section>
  )
}

function EnvironmentSection() {
  const environmentQuality = useSettingsStore((s) => s.environmentQuality)
  const setEnvironmentQuality = useSettingsStore((s) => s.setEnvironmentQuality)

  const showHitbox = useSettingsStore((s) => s.showHitbox)
  const setShowHitbox = useSettingsStore((s) => s.setShowHitbox)

  const showTriggerVolumes = useSettingsStore((s) => s.showTriggerVolumes)
  const setShowTriggerVolumes = useSettingsStore((s) => s.setShowTriggerVolumes)

  const antialiasing = useSettingsStore((s) => s.antialiasing)
  const setAntialiasing = useSettingsStore((s) => s.setAntialiasing)

  const physicsInterpolation = useSettingsStore((s) => s.physicsInterpolation)
  const setPhysicsInterpolation = useSettingsStore((s) => s.setPhysicsInterpolation)

  return (
    <section>
      <SectionHeading
        title="Environment"
        description="Sky, fog, distant landmarks, and ground shadows; applies everywhere a 3D scene is shown, not just Practice."
      />
      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-neutral-700">Environment Quality</legend>
        <div className="mt-2 space-y-2">
          {ENVIRONMENT_QUALITY_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setEnvironmentQuality(option.value)}
              aria-pressed={environmentQuality === option.value}
              className={`block w-full rounded-md border px-3 py-2 text-left text-sm ${
                environmentQuality === option.value
                  ? 'border-neutral-900 bg-neutral-900 text-white'
                  : 'border-neutral-300 text-neutral-700'
              }`}
            >
              <span className="font-medium">{option.label}</span>
              <p
                className={`mt-0.5 text-xs ${
                  environmentQuality === option.value ? 'text-neutral-300' : 'text-neutral-500'
                }`}
              >
                {option.description}
              </p>
            </button>
          ))}
        </div>
        <div className="mt-4 border-t border-neutral-200 pt-4">
          <ToggleRow
            label="Show vehicle hitbox"
            description="Display the physical collision box around the vehicle."
            checked={showHitbox}
            onChange={setShowHitbox}
          />
          <ToggleRow
            label="Show trigger volumes"
            description="Display the trigger volumes in the environment."
            checked={showTriggerVolumes}
            onChange={setShowTriggerVolumes}
          />
        </div>
        <div className="mt-4 border-t border-neutral-200 pt-4">
          <legend className="text-sm font-medium text-neutral-700">Graphics</legend>
          <ToggleRow
            label="Anti-aliasing"
            description="Smooths jagged edges. WebGL creates this with the renderer, so it takes effect the next time a 3D scene starts (e.g. after leaving and returning to Practice); never interrupts a session already in progress."
            checked={antialiasing}
            onChange={setAntialiasing}
          />
          <ToggleRow
            label="Physics interpolation"
            description="Smooths vehicle motion between physics ticks instead of showing the raw, stair-stepped simulation rate; trades a small, fixed amount of visual latency (one physics tick, 8.33 ms at 120 Hz and 1x simulation speed) for smoother-looking movement. Takes effect immediately, mid-session, with no effect on the physics itself."
            checked={physicsInterpolation}
            onChange={setPhysicsInterpolation}
          />
        </div>
      </fieldset>
    </section>
  )
}

const AUDIO_VOLUME_ROWS = [
  { key: 'masterVolume', label: 'Master Volume' },
  { key: 'engineVolume', label: 'Engine' },
  { key: 'boostVolume', label: 'Boost' },
  { key: 'windVolume', label: 'Wind' },
  { key: 'movementVolume', label: 'Movement Effects' },
  { key: 'musicVolume', label: 'Music' },
] as const satisfies readonly {
  key: keyof AudioSettings
  label: string
}[]

function AudioSection() {
  const audio = useSettingsStore((s) => s.audioSettings)
  const setAudio = useSettingsStore((s) => s.setAudioSetting)
  const resetAudio = useSettingsStore((s) => s.resetAudioSettings)

  return (
    <section>
      <SectionHeading
        title="Audio"
        description="Adjust music and vehicle sound effects independently."
      />
      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-neutral-700">Volume</legend>
        {AUDIO_VOLUME_ROWS.map(({ key, label }) => (
          <SliderRow
            key={key}
            label={label}
            value={audio[key]}
            min={0}
            max={1}
            step={0.01}
            format={(value) => `${Math.round(value * 100)}%`}
            onChange={(value) => setAudio(key, value)}
          />
        ))}
      </fieldset>
      <div className="mt-4 border-t border-neutral-200 pt-4">
        <ToggleRow
          label="Background music"
          checked={audio.musicEnabled}
          description="Keep music playing while navigating and training."
          onChange={(value) => setAudio('musicEnabled', value)}
        />
        <ToggleRow
          label="Shuffle music"
          checked={audio.shuffleMusic}
          onChange={(value) => setAudio('shuffleMusic', value)}
        />
      </div>
      <button
        type="button"
        onClick={resetAudio}
        className="mt-4 rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700"
      >
        Reset Audio Settings
      </button>
    </section>
  )
}

export function SettingsPage() {
  const [sectionId, setSectionId] = useState<SectionId>('controls')
  const [confirmReset, setConfirmReset] = useState(false)
  const controllerId = useControllerId()
  const [leftShoulder, rightShoulder] = controllerShoulders(controllerId)
  const resetToDefaults = useSettingsStore((s) => s.resetToDefaults)

  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center p-6 pt-24 pb-14">
      <div
        data-pad-scroll
        className="w-full max-w-2xl max-h-full overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm"
      >
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700"
          >
            Reset to Defaults
          </button>
        </div>

        {controllerId && (
          <p className="mt-4 text-xs text-neutral-500">
            {leftShoulder} / {rightShoulder} · Change section
          </p>
        )}
        <div data-pad-tabs className="mt-4 flex flex-wrap gap-2 border-b border-neutral-200">
          {SECTIONS.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => setSectionId(section.id)}
              aria-pressed={sectionId === section.id}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
                sectionId === section.id
                  ? 'border-neutral-900 text-neutral-900'
                  : 'border-transparent text-neutral-500'
              }`}
            >
              {section.label}
            </button>
          ))}
        </div>

        <div className="mt-6">
          {sectionId === 'controls' && <ControlsSection />}
          {sectionId === 'camera' && <CameraSection />}
          {sectionId === 'vehicle' && <VehicleSection />}
          {sectionId === 'practice' && <PracticeSection />}
          {sectionId === 'environment' && <EnvironmentSection />}
          {sectionId === 'audio' && <AudioSection />}
        </div>
      </div>
      {confirmReset && (
        <ConfirmActionDialog
          title="Reset settings?"
          description="Restore all settings and bindings to their default values."
          confirmLabel="Reset settings"
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            resetToDefaults()
            setConfirmReset(false)
          }}
        />
      )}
    </div>
  )
}
