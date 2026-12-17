import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  VEHICLE_AVAILABLE_SKINS,
  VEHICLE_COLORS,
  VEHICLE_SPECIAL_SKINS,
  type VehicleSkin,
} from '@/constants/vehicleSkins'
import { useSettingsStore, type VehicleModelId } from '@/state/settingsStore'
import { GarageScene } from './GarageScene'
import { GaragePreviewBoundary } from './GaragePreviewBoundary'
import { VehicleArtwork } from './VehicleArtwork'

const MODELS: { id: VehicleModelId; name: string; detail: string }[] = [
  { id: 'brixen', name: 'Brixen', detail: 'Compact body' },
  { id: 'ryvex', name: 'Ryvex', detail: 'Sport body' },
  { id: 'procedural', name: 'Procedural', detail: 'Training placeholder' },
]

function skinInfo(skin: VehicleSkin): { name: string; colors: readonly string[] } {
  if (skin in VEHICLE_COLORS) {
    return {
      name: skin[0]!.toUpperCase() + skin.slice(1),
      colors: [VEHICLE_COLORS[skin as keyof typeof VEHICLE_COLORS]],
    }
  }
  return {
    name: VEHICLE_SPECIAL_SKINS[skin as keyof typeof VEHICLE_SPECIAL_SKINS].label,
    colors: VEHICLE_SPECIAL_SKINS[skin as keyof typeof VEHICLE_SPECIAL_SKINS].colors,
  }
}

function SkinChoice({
  skin,
  selected,
  onSelect,
}: {
  skin: VehicleSkin
  selected: boolean
  onSelect: () => void
}) {
  const { name, colors } = skinInfo(skin)
  return (
    <button
      type="button"
      className="game-skin-choice"
      aria-label={`Select ${name}`}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span
        className="game-skin-swatch"
        style={{
          background:
            colors.length === 1 ? colors[0] : `linear-gradient(135deg, ${colors.join(', ')})`,
        }}
      >
        {selected && <span aria-hidden="true">✓</span>}
      </span>
      <span>{name}</span>
    </button>
  )
}

export function GaragePage() {
  const [rotating, setRotating] = useState(true)
  const reducedMotion = useSettingsStore((state) => state.reducedMotion)
  const model = useSettingsStore((state) => state.vehicleModel)
  const skin = useSettingsStore((state) => state.vehicleSkin)
  const setModel = useSettingsStore((state) => state.setVehicleModel)
  const setSkin = useSettingsStore((state) => state.setVehicleSkin)
  const available: readonly VehicleSkin[] = VEHICLE_AVAILABLE_SKINS[model]
  const standard = available.filter((id) => id in VEHICLE_COLORS)
  const special = available.filter((id) => id in VEHICLE_SPECIAL_SKINS)
  const selected = MODELS.find((item) => item.id === model)!
  const finish = available.includes(skin) ? skinInfo(skin) : null

  return (
    <section
      className="game-garage"
      aria-labelledby="garage-title"
      data-menu-spatial
      data-pad-scroll
    >
      <div className="game-garage-stage">
        <GaragePreviewBoundary
          fallback={<VehicleArtwork model={model} colors={finish?.colors ?? []} />}
        >
          <GarageScene model={model} skin={skin} rotating={rotating} />
        </GaragePreviewBoundary>
        <div className="game-garage-heading">
          <p className="game-eyebrow">Main menu / Garage</p>
          <h1 id="garage-title" className="game-screen-title">
            Garage
          </h1>
          <p>Drag to orbit · Scroll to zoom</p>
        </div>
        <div className="game-garage-loadout">
          <p className="game-eyebrow">Active loadout</p>
          <h2>{selected.name}</h2>
          <p>
            {finish?.name ?? 'Default finish'} · {selected.detail}
          </p>
          <button
            type="button"
            className="game-choice game-rotate-toggle"
            aria-pressed={rotating && !reducedMotion}
            disabled={reducedMotion}
            onClick={() => setRotating((value) => !value)}
          >
            Auto rotate {rotating && !reducedMotion ? 'On' : 'Off'}
          </button>
        </div>
      </div>
      <div className="game-garage-controls" data-pad-scroll>
        <p className="game-eyebrow">Customize loadout</p>
        <fieldset className="game-control-panel">
          <legend>Vehicle</legend>
          <div className="game-model-grid">
            {MODELS.map((item) => (
              <button
                key={item.id}
                type="button"
                data-pad-primary={model === item.id ? '' : undefined}
                className="game-choice game-model-choice"
                aria-pressed={model === item.id}
                onClick={() => setModel(item.id)}
              >
                <span>
                  <strong>{item.name}</strong>
                  <small>{item.detail}</small>
                </span>
              </button>
            ))}
          </div>
        </fieldset>
        {available.length > 0 ? (
          <>
            <fieldset className="game-control-panel">
              <legend>Standard colors</legend>
              <div className="game-skin-grid">
                {standard.map((id) => (
                  <SkinChoice
                    key={id}
                    skin={id}
                    selected={skin === id}
                    onSelect={() => setSkin(id)}
                  />
                ))}
              </div>
            </fieldset>
            <fieldset className="game-control-panel">
              <legend>Special liveries</legend>
              <div className="game-skin-grid">
                {special.map((id) => (
                  <SkinChoice
                    key={id}
                    skin={id}
                    selected={skin === id}
                    onSelect={() => setSkin(id)}
                  />
                ))}
              </div>
            </fieldset>
          </>
        ) : (
          <p className="game-detail-note">This training placeholder has no customizable skins.</p>
        )}
        <Link to="/practice?mode=arena" className="game-launch-button">
          Test drive <span aria-hidden="true">›</span>
        </Link>
        <p className="game-detail-note">
          Changes are saved automatically. All models use the same physical hitbox.
        </p>
      </div>
    </section>
  )
}
