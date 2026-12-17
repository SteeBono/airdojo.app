import { useState } from 'react'
import { MenuStepper } from '@/ui/components/MenuStepper'
import { useSettingsStore } from '@/state/settingsStore'
import {
  DEFAULT_VIDEO_SETTINGS,
  FPS_LIMITS,
  RENDER_SCALES,
  type FpsLimit,
  type RenderScale,
} from '@/state/videoSettings'
import { ENVIRONMENT_QUALITIES } from '@/state/settings/settingsLimits'
import { DEFAULT_GENERAL_SETTINGS } from '@/state/settings/settingsDefaults'
import { GRAPHICS_STATUS_LABELS, useGraphicsDiagnostics } from '@/recovery/graphicsDiagnostics'
import { setFullscreen, useFullscreen } from '@/ui/platform/useFullscreen'
import { ToggleRow } from '@/ui/components/fields/SettingRows'
import { useSettingInfo } from '@/ui/components/fields/settingInfo'

const QUALITY_LABELS = { minimal: 'Minimal', standard: 'Standard', enhanced: 'Enhanced' } as const
const formatFps = (value: FpsLimit) => (value === 0 ? 'Unlimited' : `${value} FPS`)
const formatResolution = (value: RenderScale) => (value === 'auto' ? 'Auto' : `${value}%`)

function VideoHeading({ children }: { children: string }) {
  return <h3 className="game-eyebrow mt-6 mb-2">{children}</h3>
}

function VideoStepper<T extends string | number>({
  label,
  description,
  defaultValue,
  options,
  value,
  format,
  onChange,
}: {
  label: string
  description: string
  defaultValue: string
  options: readonly T[]
  value: T
  format: (value: T) => string
  onChange: (value: T) => void
}) {
  const info = useSettingInfo({
    title: label,
    description,
    defaultValue,
    detail: `Options: ${options.map(format).join(' · ')}`,
  })
  return (
    <div {...info}>
      <MenuStepper
        label={label}
        min={0}
        max={options.length - 1}
        value={Math.max(0, options.indexOf(value))}
        format={(index) => format(options[index]!)}
        onChange={(index) => onChange(options[index]!)}
      />
    </div>
  )
}

export function VideoSection() {
  const video = useSettingsStore((s) => s.videoSettings)
  const setVideo = useSettingsStore((s) => s.setVideoSetting)
  const quality = useSettingsStore((s) => s.environmentQuality)
  const setQuality = useSettingsStore((s) => s.setEnvironmentQuality)
  const antialiasing = useSettingsStore((s) => s.antialiasing)
  const setAntialiasing = useSettingsStore((s) => s.setAntialiasing)
  const interpolation = useSettingsStore((s) => s.physicsInterpolation)
  const setInterpolation = useSettingsStore((s) => s.setPhysicsInterpolation)
  const showHitbox = useSettingsStore((s) => s.showHitbox)
  const setShowHitbox = useSettingsStore((s) => s.setShowHitbox)
  const showTriggerVolumes = useSettingsStore((s) => s.showTriggerVolumes)
  const setShowTriggerVolumes = useSettingsStore((s) => s.setShowTriggerVolumes)
  const status = useGraphicsDiagnostics((s) => s.status)
  const renderer = useGraphicsDiagnostics((s) => s.renderer)
  const fullscreen = useFullscreen()
  const [fullscreenError, setFullscreenError] = useState('')

  const changeDisplay = async (value: 'windowed' | 'fullscreen') => {
    setFullscreenError('')
    try {
      await setFullscreen(value === 'fullscreen')
    } catch {
      setFullscreenError(
        'Fullscreen is unavailable. Try using the mouse or your browser’s fullscreen shortcut.',
      )
    }
  }

  return (
    <section>
      <h2 className="text-sm font-medium">Video</h2>
      <p className="mt-1 text-sm text-neutral-500">
        Display, rendering performance and graphics. Physics remains at 120 Hz.
      </p>
      <VideoHeading>Display</VideoHeading>
      <VideoStepper
        label="Display mode"
        description="Switch between the browser window and document fullscreen. Requires a browser-approved user interaction."
        defaultValue="Windowed"
        options={['windowed', 'fullscreen'] as const}
        value={fullscreen ? 'fullscreen' : 'windowed'}
        format={(value) => (value === 'fullscreen' ? 'Fullscreen' : 'Windowed')}
        onChange={(value) => void changeDisplay(value)}
      />
      {fullscreenError && (
        <p role="status" className="mt-2 text-sm text-amber-300">
          {fullscreenError}
        </p>
      )}
      <VideoHeading>Performance</VideoHeading>
      <VideoStepper
        label="FPS limit"
        description="Maximum average presentation rate. Browser refresh rate and hardware may limit actual FPS. Input and physics updates are not throttled."
        defaultValue={formatFps(DEFAULT_VIDEO_SETTINGS.fpsLimit)}
        options={FPS_LIMITS}
        value={video.fpsLimit}
        format={formatFps}
        onChange={(value) => setVideo('fpsLimit', value)}
      />
      <VideoStepper
        label="Render resolution"
        description="Auto uses the environment quality and device pixel ratio. Percentages are relative to the game viewport in CSS pixels. Lower values reduce GPU workload without changing the HUD or physics."
        defaultValue={formatResolution(DEFAULT_VIDEO_SETTINGS.renderScale)}
        options={RENDER_SCALES}
        value={video.renderScale}
        format={formatResolution}
        onChange={(value) => setVideo('renderScale', value)}
      />
      <ToggleRow
        label="Adaptive resolution"
        checked={video.adaptiveResolution}
        defaultValue={DEFAULT_VIDEO_SETTINGS.adaptiveResolution}
        onChange={(value) => setVideo('adaptiveResolution', value)}
        description="Adjust internal resolution during active gameplay to aim for 60 FPS (or a lower FPS limit). Render resolution is the upper bound; minimum is 50% of CSS pixels. Changes do not overwrite your saved resolution."
      />
      <ToggleRow
        label="Ultra-light mode"
        checked={video.ultraLight}
        defaultValue={DEFAULT_VIDEO_SETTINGS.ultraLight}
        onChange={(value) => setVideo('ultraLight', value)}
        description="Reduce decorative geometry, reflections, complex shadows and particle effects. Auto resolution uses 100%; anti-aliasing is disabled when the next scene starts. Physics, boost, audio and training indicators remain unchanged."
      />
      <VideoHeading>Graphics</VideoHeading>
      <VideoStepper
        label="Environment quality"
        description="Minimal: sky and grid. Standard: fog and distant landmarks. Enhanced: additional ground contact shadows."
        defaultValue={QUALITY_LABELS[DEFAULT_GENERAL_SETTINGS.environmentQuality]}
        options={ENVIRONMENT_QUALITIES}
        value={quality}
        format={(value) => QUALITY_LABELS[value]}
        onChange={setQuality}
      />
      <ToggleRow
        label="Anti-aliasing"
        checked={antialiasing}
        defaultValue={DEFAULT_GENERAL_SETTINGS.antialiasing}
        onChange={setAntialiasing}
        description="Smooth jagged edges. Takes effect the next time a 3D scene starts. Ultra-light overrides this preference while enabled."
      />
      <ToggleRow
        label="Physics interpolation"
        checked={interpolation}
        defaultValue={DEFAULT_GENERAL_SETTINGS.physicsInterpolation}
        onChange={setInterpolation}
        description="Smooth motion between physics ticks. Adds one tick of visual latency at 1x speed; does not change physics."
      />
      <VideoHeading>Diagnostics</VideoHeading>
      <ToggleRow
        label="Show FPS counter"
        checked={video.showFps}
        defaultValue={DEFAULT_VIDEO_SETTINGS.showFps}
        onChange={(value) => setVideo('showFps', value)}
        description="Show actual rendered FPS and GPU statistics during gameplay only."
      />
      <ToggleRow
        label="Show vehicle hitbox"
        checked={showHitbox}
        defaultValue={DEFAULT_GENERAL_SETTINGS.showHitbox}
        onChange={setShowHitbox}
        description="Display the physical collision box around the vehicle."
      />
      <ToggleRow
        label="Show trigger volumes"
        checked={showTriggerVolumes}
        defaultValue={DEFAULT_GENERAL_SETTINGS.showTriggerVolumes}
        onChange={setShowTriggerVolumes}
        description="Display the trigger volumes in the environment."
      />
      <div className="game-setting-row mt-3">
        <span>Graphics acceleration</span>
        <strong>{GRAPHICS_STATUS_LABELS[status]}</strong>
      </div>
      {renderer && <p className="mt-2 break-all text-xs text-neutral-500">{renderer}</p>}
      {status === 'unchecked' && (
        <p className="mt-2 text-xs text-neutral-500">
          Open Garage or Practice to check the actual WebGL renderer.
        </p>
      )}
      {status === 'software' && (
        <p role="status" className="mt-2 text-sm text-amber-300">
          Software rendering may be slow. Enable browser graphics acceleration and restart the
          browser, or try Ultra-light mode and a lower render resolution.
        </p>
      )}
    </section>
  )
}
