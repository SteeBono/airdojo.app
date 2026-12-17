import { SessionShell } from '../../session/SessionShell'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { findCuratedCourse } from '@/maps/courses/registry'
import { MenuStepper } from '@/ui/components/MenuStepper'
import { useSettingsStore } from '@/state/settingsStore'
import { NativeCourseScene } from './NativeCourseMode'
import { useNativeCourseMode } from './useNativeCourseMode'
import { NativeCourseStats } from './NativeCourseStats'
import { CuratedCourseControls } from './CuratedCourseControls'
import { ProceduralCourseControls } from './ProceduralCourseControls'
import { CourseResult } from './CourseResult'
import { FallRecoveryModal } from './FallRecoveryModal'

export function RingsSession() {
  const [searchParams, setSearchParams] = useSearchParams()
  const practiceSettings = useSettingsStore((s) => s.practiceSettings)
  const requestedCourse = findCuratedCourse(searchParams.get('course'))
  const nativeCourse = useNativeCourseMode(
    requestedCourse?.map,
    searchParams.get('source') === 'procedural' && !requestedCourse ? 'procedural' : 'curated',
  )
  const recoveryActive = nativeCourse.frame.phase === 'awaiting-action'

  // React to history/direct links without remounting the session for local map changes.
  useEffect(() => {
    const requested = findCuratedCourse(searchParams.get('course'))
    if (requested) {
      nativeCourse.setCourseSource('curated')
      if (requested.map !== nativeCourse.map) nativeCourse.switchNativeCourse(requested.map)
    } else if (searchParams.get('source') === 'procedural') {
      nativeCourse.setCourseSource('procedural')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- URL changes only, not telemetry updates
  }, [searchParams])

  return (
    <SessionShell
      mode="native-course"
      preparationIdentity={nativeCourse.map}
      courseStillLoading={nativeCourse.frame.phase === 'loading'}
      recoveryActive={recoveryActive}
      resultVisible={nativeCourse.frame.status.completed}
      onRestart={nativeCourse.handleReset}
      actions={[
        {
          button: 'reset',
          onPress: nativeCourse.handleReset,
          enabled: !recoveryActive && nativeCourse.frame.phase !== 'falling',
        },
        {
          button: 'respawn',
          onPress: nativeCourse.handleManualRespawn,
          enabled:
            !recoveryActive &&
            (nativeCourse.frame.phase === 'ready' || nativeCourse.frame.phase === 'playing'),
        },
      ]}
      hud={{
        courseLabel: nativeCourse.map.metadata.name,
        elapsedSec: practiceSettings.showTimer ? nativeCourse.frame.status.elapsedSec : undefined,
        checkpointsPassed: practiceSettings.showCheckpoints
          ? nativeCourse.frame.status.checkpointsPassed
          : undefined,
        totalCheckpoints: nativeCourse.frame.status.totalCheckpoints,
        fallCount: nativeCourse.frame.fallCount,
        boost: nativeCourse.frame.telemetry?.boost,
        orientationHint: nativeCourse.orientationHint,
        statusMessage:
          nativeCourse.frame.phase === 'falling'
            ? `Recovery in ${Math.ceil(nativeCourse.frame.recoveryRemainingSec)}s`
            : nativeCourse.frame.phase === 'ready'
              ? 'Ready to fly'
              : undefined,
      }}
      renderScene={({
        vehicleRef,
        bindings,
        deadzone,
        controlSettings,
        cameraSettings,
        vehicleModel,
        isPaused,
        practiceSettings,
        physicsInterpolation,
      }) => (
        <NativeCourseScene
          state={nativeCourse}
          vehicleRef={vehicleRef}
          bindings={bindings}
          deadzone={deadzone}
          controlSettings={controlSettings}
          practiceSettings={practiceSettings}
          cameraSettings={cameraSettings}
          vehicleModel={vehicleModel}
          isPaused={isPaused}
          interpolate={physicsInterpolation}
        />
      )}
      pauseControls={
        <div className="flex flex-col gap-3">
          <NativeCourseStats
            status={nativeCourse.frame.status}
            phase={nativeCourse.frame.phase}
            fallCount={nativeCourse.frame.fallCount}
            showTimer={practiceSettings.showTimer}
            showCheckpoints={practiceSettings.showCheckpoints}
            onReset={nativeCourse.handleReset}
            orientationHint={nativeCourse.orientationHint}
          />
          <MenuStepper
            label="Course type"
            min={0}
            max={1}
            value={nativeCourse.courseSource === 'curated' ? 0 : 1}
            format={(v) => (v === 0 ? 'Curated' : 'Procedural')}
            onChange={(v) => nativeCourse.setCourseSource(v === 0 ? 'curated' : 'procedural')}
            wrap
          />
          {nativeCourse.courseSource === 'curated' && (
            <CuratedCourseControls
              activeMapId={nativeCourse.map.metadata.id}
              onSelect={(map) => {
                nativeCourse.switchNativeCourse(map)
                setSearchParams(
                  (previous) => {
                    const params = new URLSearchParams(previous)
                    params.set('course', map.metadata.id)
                    params.delete('source')
                    return params
                  },
                  { replace: true },
                )
              }}
            />
          )}
          {nativeCourse.courseSource === 'procedural' && (
            <ProceduralCourseControls
              seed={nativeCourse.proceduralSeed}
              onSeedChange={nativeCourse.setProceduralSeed}
              onGenerate={() => {
                nativeCourse.handleGenerateProceduralCourse()
                setSearchParams(
                  (previous) => {
                    const params = new URLSearchParams(previous)
                    params.delete('course')
                    params.set('source', 'procedural')
                    return params
                  },
                  { replace: true },
                )
              }}
              onUseHandAuthored={() => {
                nativeCourse.handleUseHandAuthoredCourse()
                setSearchParams(
                  (previous) => {
                    const params = new URLSearchParams(previous)
                    params.delete('course')
                    params.delete('source')
                    return params
                  },
                  { replace: true },
                )
              }}
              isProcedural={nativeCourse.isProceduralCourse}
              error={nativeCourse.proceduralError}
              requireOrientation={nativeCourse.requireOrientation}
              onRequireOrientationChange={nativeCourse.setRequireOrientation}
              ringCount={nativeCourse.proceduralRingCount}
              onRingCountChange={nativeCourse.setProceduralRingCount}
              difficulty={nativeCourse.proceduralDifficulty}
              onDifficultyChange={nativeCourse.setProceduralDifficulty}
            />
          )}
        </div>
      }
      overlay={
        !recoveryActive &&
        nativeCourse.frame.status.completed && (
          <CourseResult
            name={nativeCourse.map.metadata.name}
            status={nativeCourse.frame.status}
            fallCount={nativeCourse.frame.fallCount}
            onRestart={nativeCourse.handleReset}
          />
        )
      }
      recovery={
        <FallRecoveryModal
          status={nativeCourse.frame.status}
          fallCount={nativeCourse.frame.fallCount}
          onAction={nativeCourse.handleRecoveryChoice}
        />
      }
    />
  )
}
