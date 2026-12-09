interface SpatialControlsProps {
  running: boolean
  onToggleRunning: () => void
  onReset: () => void
}

export function SpatialControls({ running, onToggleRunning, onReset }: SpatialControlsProps) {
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-md bg-amber-50 p-3 text-xs text-amber-800">
        This uses RocketSim compiled to WebAssembly. RocketSim is a third-party physics
        implementation; dodge direction and self-righting may differ from Rocket League.
      </p>

      <p className="text-sm text-neutral-600">
        Use the stick to pitch/yaw, the roll buttons to roll, accelerate for steady forward thrust
        (boost adds a stronger push on top), reverse to brake/back up, and jump; press again in the
        air for a double jump. Reset respawns instantly. All of these are bindable in Settings.
      </p>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onToggleRunning}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700"
        >
          {running ? 'Pause' : 'Resume'}
        </button>
        <button
          type="button"
          onClick={onReset}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700"
        >
          Reset
        </button>
      </div>
    </div>
  )
}
