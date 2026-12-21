import { useState } from 'react'
import { Link } from 'react-router-dom'
import { GameButton } from '@/ui/components/GameButton'
import { ConfirmActionDialog } from '@/ui/components/ConfirmActionDialog'
import { controllerShoulders, useControllerId } from '@/input/gamepadIdentity'
import { SettingInfoContext, type SettingInfo } from '@/ui/components/fields/settingInfo'
import { useSettingsStore } from '@/state/settingsStore'
import { ControlsSection } from './sections/ControlsSection'
import { BindingsSection } from './sections/BindingsSection'
import { CameraSection } from './sections/CameraSection'
import { PracticeSection } from './sections/PracticeSection'
import { VideoSection } from './sections/VideoSection'
import { TrainingAssistsSection } from './sections/TrainingAssistsSection'
import { AudioSection } from './sections/AudioSection'

const SECTIONS = [
  { id: 'controls', label: 'Controller' },
  { id: 'bindings', label: 'Bindings' },
  { id: 'camera', label: 'Camera' },
  { id: 'practice', label: 'Practice' },
  { id: 'assists', label: 'Training Assists' },
  { id: 'video', label: 'Video' },
  { id: 'audio', label: 'Audio' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

export function SettingsPanel({
  inGame = false,
  onBack,
}: {
  inGame?: boolean
  onBack?: () => void
}) {
  const [sectionId, setSectionId] = useState<SectionId>('controls')
  const [confirmReset, setConfirmReset] = useState(false)
  const [info, setInfo] = useState<SettingInfo | null>(null)
  const controllerId = useControllerId()
  const [leftShoulder, rightShoulder] = controllerShoulders(controllerId)
  const resetToDefaults = useSettingsStore((s) => s.resetToDefaults)

  return (
    <div
      className={inGame ? 'game-settings game-settings-overlay' : 'game-settings'}
      data-menu-spatial
      {...(inGame ? { 'data-pause-settings': '' } : {})}
    >
      <div data-pad-scroll className="game-settings-content game-dark-controls">
        <div className="flex items-center justify-between">
          <div>
            <p className="game-eyebrow">
              {inGame ? 'TRAINING / PAUSED' : 'MAIN MENU / CONFIGURATION'}
            </p>
            <h1 className="game-screen-title">Settings</h1>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {!inGame && (
              <GameButton onClick={() => setConfirmReset(true)}>Reset to Defaults</GameButton>
            )}
            {inGame ? (
              <button
                type="button"
                data-pause-back
                data-pad-primary
                onClick={onBack}
                className="game-choice"
              >
                Back to pause menu
              </button>
            ) : (
              <Link to="/recovery" className="game-button game-button--danger">
                Recovery &amp; reset data
              </Link>
            )}
          </div>
        </div>

        {inGame && (
          <p className="mt-3 text-sm text-neutral-500">
            Your session stays paused. Anti-aliasing takes effect the next time a scene starts.
          </p>
        )}
        {controllerId && (
          <p className="mt-4 text-xs text-neutral-500">
            {leftShoulder} / {rightShoulder} · Change section
          </p>
        )}
        <div data-pad-tabs className="game-settings-tabs">
          {SECTIONS.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => {
                setSectionId(section.id)
                setInfo(null)
              }}
              aria-pressed={sectionId === section.id}
              className="game-choice"
            >
              {section.label}
            </button>
          ))}
        </div>

        <SettingInfoContext.Provider value={setInfo}>
          <div className="game-settings-workspace">
            <div className="game-settings-fields">
              {sectionId === 'controls' && <ControlsSection />}
              {sectionId === 'bindings' && <BindingsSection />}
              {sectionId === 'camera' && <CameraSection />}
              {sectionId === 'practice' && <PracticeSection />}
              {sectionId === 'assists' && <TrainingAssistsSection />}
              {sectionId === 'video' && <VideoSection />}
              {sectionId === 'audio' && <AudioSection />}
            </div>
            <aside className="game-setting-info" aria-label="About this setting">
              <p className="game-eyebrow">About this setting</p>
              <h2>{info?.title ?? SECTIONS.find((section) => section.id === sectionId)?.label}</h2>
              <p>
                {info?.description ??
                  (sectionId === 'bindings'
                    ? 'Choose a keyboard, mouse or gamepad binding to customize your controls.'
                    : 'Focus a setting to see its description and available options.')}
              </p>
              {info?.defaultValue !== undefined && (
                <div className="game-setting-default">
                  <small>Default</small>
                  <strong>{info.defaultValue}</strong>
                </div>
              )}
              {info?.detail && <p className="game-setting-detail">{info.detail}</p>}
            </aside>
          </div>
        </SettingInfoContext.Provider>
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
