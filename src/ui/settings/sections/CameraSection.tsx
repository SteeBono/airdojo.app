import { CAMERA_LIMITS } from '@/state/settings/settingsLimits'
import { SliderRow, ToggleRow } from '@/ui/components/fields/SettingRows'
import { SectionHeading } from './SectionHeading'
import { useSettingsStore, DEFAULT_CAMERA_SETTINGS } from '@/state/settingsStore'

export function CameraSection() {
  const cameraSettings = useSettingsStore((s) => s.cameraSettings)
  const setCameraSetting = useSettingsStore((s) => s.setCameraSetting)

  return (
    <section>
      <SectionHeading
        title="Camera"
        description="Rocket League-style third-person camera, used in Practice. Distance/Height use Rocket League's own uu units, so values from your real RL settings carry over directly."
      />
      <div className="mt-4 space-y-1">
        <SliderRow
          label="Field of View"
          description="Controls how wide the camera sees the arena."
          value={cameraSettings.fov}
          defaultValue={DEFAULT_CAMERA_SETTINGS.fov}
          {...CAMERA_LIMITS.fov}
          format={(v) => `${v}°`}
          onChange={(value) => setCameraSetting('fov', value)}
        />
        <SliderRow
          label="Distance"
          description="Sets the follow-camera distance behind the car in RocketSim units."
          value={cameraSettings.distance}
          defaultValue={DEFAULT_CAMERA_SETTINGS.distance}
          {...CAMERA_LIMITS.distance}
          format={(v) => `${v} uu`}
          onChange={(value) => setCameraSetting('distance', value)}
        />
        <SliderRow
          label="Height"
          description="Sets the follow-camera height above the car."
          value={cameraSettings.height}
          defaultValue={DEFAULT_CAMERA_SETTINGS.height}
          {...CAMERA_LIMITS.height}
          format={(v) => `${v} uu`}
          onChange={(value) => setCameraSetting('height', value)}
        />
        <SliderRow
          label="Angle"
          description="Sets the downward tilt of the follow camera."
          value={cameraSettings.angle}
          defaultValue={DEFAULT_CAMERA_SETTINGS.angle}
          {...CAMERA_LIMITS.angle}
          format={(v) => `${v}°`}
          onChange={(value) => setCameraSetting('angle', value)}
        />
        <SliderRow
          label="Stiffness"
          description="Controls how rigidly the camera follows the car’s direction and movement."
          value={cameraSettings.stiffness}
          defaultValue={DEFAULT_CAMERA_SETTINGS.stiffness}
          {...CAMERA_LIMITS.stiffness}
          onChange={(value) => setCameraSetting('stiffness', value)}
        />
        <SliderRow
          label="Swivel Speed"
          description="Controls the speed of manual camera swivel."
          value={cameraSettings.swivelSpeed}
          defaultValue={DEFAULT_CAMERA_SETTINGS.swivelSpeed}
          {...CAMERA_LIMITS.swivelSpeed}
          onChange={(value) => setCameraSetting('swivelSpeed', value)}
        />
        <SliderRow
          label="Transition Speed"
          description="Controls how quickly the swivel offset returns to center."
          value={cameraSettings.transitionSpeed}
          defaultValue={DEFAULT_CAMERA_SETTINGS.transitionSpeed}
          {...CAMERA_LIMITS.transitionSpeed}
          onChange={(value) => setCameraSetting('transitionSpeed', value)}
        />
        <ToggleRow
          label="Camera Shake"
          checked={cameraSettings.cameraShake}
          defaultValue={DEFAULT_CAMERA_SETTINGS.cameraShake}
          onChange={(value) => setCameraSetting('cameraShake', value)}
        />
        <ToggleRow
          label="Invert Swivel"
          checked={cameraSettings.invertSwivel}
          defaultValue={DEFAULT_CAMERA_SETTINGS.invertSwivel}
          onChange={(value) => setCameraSetting('invertSwivel', value)}
        />
      </div>
    </section>
  )
}
