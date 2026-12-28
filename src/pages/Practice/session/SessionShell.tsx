import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react'
import type { Group } from 'three'
import { useSettingsStore } from '@/state/settingsStore'
import type { LogicalButtonAction } from '@/input/bindings'
import { useGameplayReset } from '@/input/useGameplayReset'
import { usePauseMenu } from '@/input/usePauseMenu'
import { Scene } from '@/three/Scene'
import { PerformanceMonitor, type PerformanceStats } from '@/three/PerformanceMonitor'
import { PerformanceHUD } from '@/ui/hud/PerformanceHUD'
import { SettingsPanel } from '@/ui/settings/SettingsPanel'
import { SessionPauseMenu } from '@/ui/session/SessionPauseMenu'
import { MenuFooter } from '@/ui/shell/MenuFooter'
import { PracticeHUD } from '../PracticeHUD'
import { PRACTICE_MODE_LABELS, type PracticeMode } from '../practiceModes'

type Settings = ReturnType<typeof useSettingsStore.getState>
interface SessionSceneContext {
  vehicleRef: RefObject<Group | null>
  bindings: Settings['bindings']
  deadzone: Settings['deadzone']
  controlSettings: Settings['controlSettings']
  practiceSettings: Settings['practiceSettings']
  cameraSettings: Settings['cameraSettings']
  vehicleModel: Settings['vehicleModel']
  isPaused: boolean
  physicsInterpolation: boolean
}

interface SessionAction {
  button: LogicalButtonAction
  onPress: () => void
  enabled?: boolean
}

interface SessionShellProps {
  modeLabel?: string
  mode: PracticeMode
  indoor?: boolean
  preparationIdentity?: unknown
  courseStillLoading?: boolean
  recoveryActive?: boolean
  resultVisible?: boolean
  renderScene: (context: SessionSceneContext) => ReactNode
  hud?: Omit<ComponentProps<typeof PracticeHUD>, 'modeLabel' | 'onOptions'>
  onRestart: () => void
  restartLabel?: string
  pauseControls: ReactNode
  beforeHud?: ReactNode
  overlay?: ReactNode
  recovery?: ReactNode
  actions?: readonly SessionAction[]
  onGameplayBlocked?: () => void
}

function SessionInputAction({ action, paused }: { action: SessionAction; paused: boolean }) {
  useGameplayReset(!paused && action.enabled !== false, action.onPress, action.button)
  return null
}

/** Owns common presentation and input lifecycle; mode controllers supply scene and UI slots.
 * The scene callback is pure JSX composition, not a component or a place to call hooks. */
export function SessionShell({
  mode,
  modeLabel = PRACTICE_MODE_LABELS[mode],
  indoor = false,
  preparationIdentity = null,
  courseStillLoading = false,
  recoveryActive = false,
  resultVisible = false,
  renderScene,
  hud,
  onRestart,
  restartLabel = 'Restart training',
  pauseControls,
  beforeHud,
  overlay,
  recovery,
  actions = [],
  onGameplayBlocked,
}: SessionShellProps) {
  const bindings = useSettingsStore((s) => s.bindings)
  const deadzone = useSettingsStore((s) => s.deadzone)
  const vehicleModel = useSettingsStore((s) => s.vehicleModel)
  const vehicleSkin = useSettingsStore((s) => s.vehicleSkin)
  const showHitbox = useSettingsStore((s) => s.showHitbox)
  const ultraLight = useSettingsStore((s) => s.videoSettings.ultraLight)
  const environmentQuality = useSettingsStore((s) => s.environmentQuality)
  const controlSettings = useSettingsStore((s) => s.controlSettings)
  const cameraSettings = useSettingsStore((s) => s.cameraSettings)
  const practiceSettings = useSettingsStore((s) => s.practiceSettings)
  const physicsInterpolation = useSettingsStore((s) => s.physicsInterpolation)

  const vehicleRef = useRef<Group>(null)

  const [performanceStats, setPerformanceStats] = useState<PerformanceStats | null>(null)
  const pauseMenu = usePauseMenu(!recoveryActive)
  const openPause = pauseMenu.open
  const [contextLost, setContextLost] = useState(false)
  const onContextLossChange = useCallback(
    (lost: boolean) => {
      setContextLost(lost)
      if (lost) openPause()
    },
    [openPause],
  )
  // A fresh identity also prevents a late completion from an old mode from unlocking this one.
  const preparationToken = useMemo(
    () => ({
      mode,
      preparationIdentity,
      vehicleModel,
      vehicleSkin,
      environmentQuality,
      ultraLight,
      showHitbox,
    }),
    [
      mode,
      preparationIdentity,
      vehicleModel,
      vehicleSkin,
      environmentQuality,
      ultraLight,
      showHitbox,
    ],
  )
  const [preparedToken, setPreparedToken] = useState<object | null>(null)
  const scenePreparing = preparedToken !== preparationToken
  const preparation = useMemo(
    () => ({ token: preparationToken, onPrepared: setPreparedToken }),
    [preparationToken],
  )
  // Keep the loading/input overlay up until the course publishes its first car telemetry.
  // Only scenePreparing stops the render loop: the course needs frame synchronization to become ready.
  const sessionPreparing = scenePreparing || courseStillLoading
  const isPaused = pauseMenu.isOpen || sessionPreparing || contextLost
  const showOptions = pauseMenu.isOpen && !recoveryActive && !contextLost
  const [settingsOpen, setSettingsOpen] = useState(false)
  const resume = () => {
    setSettingsOpen(false)
    pauseMenu.close()
  }
  // Course switches and shader preparation must finish before gameplay or Resume.
  const resumeBlocked = sessionPreparing || contextLost
  const showFps = useSettingsStore((state) => state.videoSettings.showFps)
  const showPerformance = showFps && !isPaused && !recoveryActive && !resultVisible

  useEffect(() => {
    if (isPaused) onGameplayBlocked?.()
  }, [isPaused, onGameplayBlocked])

  return (
    <div className="absolute inset-0 game-practice">
      {actions.map((action) => (
        <SessionInputAction key={action.button} action={action} paused={isPaused} />
      ))}
      <div className="absolute inset-0">
        <Scene
          cameraPreset="rear"
          onContextLossChange={onContextLossChange}
          indoor={indoor}
          preparation={scenePreparing ? preparation : undefined}
          preparing={scenePreparing}
          adaptiveActive={!isPaused && !recoveryActive && !resultVisible}
        >
          <PerformanceMonitor
            onUpdate={setPerformanceStats}
            paused={!showPerformance}
            resetKey={`${environmentQuality}:${vehicleModel}:${ultraLight}`}
          />
          {renderScene({
            vehicleRef,
            bindings,
            deadzone,
            controlSettings,
            practiceSettings,
            cameraSettings,
            vehicleModel,
            isPaused,
            physicsInterpolation,
          })}
        </Scene>
      </div>
      {sessionPreparing && !contextLost && (
        <div
          data-gameplay-blocked
          className="pointer-events-auto absolute inset-0 z-40 grid place-items-center bg-slate-950 text-white"
        >
          <section className="w-full max-w-sm space-y-4 p-6 text-center">
            <p className="text-xs font-bold tracking-[0.25em] text-sky-400">AIRDOJO / LOADING</p>
            <h2 className="text-2xl font-semibold">Preparing training</h2>
            <p role="status" className="text-sm text-slate-300">
              Initializing the scene and compiling graphics.
            </p>
            <div className="h-1 animate-pulse rounded bg-sky-400/60" aria-hidden="true" />
            <a href="/recovery" className="inline-block text-xs text-slate-400 underline">
              Open recovery
            </a>
          </section>
        </div>
      )}
      {showPerformance && <PerformanceHUD stats={performanceStats} />}
      {!contextLost && !showOptions && !sessionPreparing && beforeHud}
      {!contextLost && !showOptions && !recoveryActive && !sessionPreparing && (
        <PracticeHUD
          {...hud}
          modeLabel={modeLabel}
          simulationSpeed={hud?.simulationSpeed ?? practiceSettings.simulationSpeed}
          onOptions={pauseMenu.open}
        />
      )}
      {showOptions &&
        (settingsOpen ? (
          <div className="game-pause-overlay" data-menu-sound-scope>
            <SettingsPanel inGame onBack={() => setSettingsOpen(false)} />
            <MenuFooter paused={false} home={false} spatial />
          </div>
        ) : (
          <SessionPauseMenu
            modeLabel={modeLabel}
            resumeBlocked={resumeBlocked}
            restartLabel={restartLabel}
            onResume={resume}
            onSettings={() => setSettingsOpen(true)}
            onRestart={onRestart}
          >
            {pauseControls}
          </SessionPauseMenu>
        ))}
      {!contextLost && !showOptions && !sessionPreparing && overlay}
      {!contextLost && recoveryActive && recovery}
    </div>
  )
}
