import { useSettingsStore } from '@/state/settingsStore'
import { computeRecommendedInput } from '@/engine/targeting'
import { StickGuidance } from '@/pages/Training/StickGuidance'
import { FeedbackPanel } from '@/pages/Training/FeedbackPanel'
import { SessionSummary } from '@/pages/Training/SessionSummary'
import { DynamicStats } from '@/pages/Training/DynamicStats'
import type { AirRollTrainingModeState } from './modes/useAirRollTrainingMode'

const OVERLAY_CARD =
  'pointer-events-auto rounded-2xl border border-neutral-200 bg-white/90 shadow-lg shadow-neutral-900/5'

interface AirRollTrainingOverlayProps {
  state: AirRollTrainingModeState
}

export function AirRollTrainingOverlay({ state }: AirRollTrainingOverlayProps) {
  const bindings = useSettingsStore((s) => s.bindings)
  const deadzone = useSettingsStore((s) => s.deadzone)

  const correctedHistory = state.history.filter(
    (h): h is Exclude<typeof h, 'timeout'> => h !== 'timeout',
  )

  return (
    <>
      {state.subMode === 'dynamic' && !state.dynamicRunning && (
        <div className="absolute bottom-4 left-4 rounded-lg bg-black/60 px-3 py-2 text-sm text-white">
          Rotation paused
        </div>
      )}

      <div
        data-pad-scroll
        className="pointer-events-auto absolute bottom-12 right-4 top-20 flex w-[calc(100%-2rem)] max-w-xs flex-col gap-4 overflow-y-auto sm:right-6 sm:top-24"
      >
        {state.subMode === 'static' ? (
          <>
            <div className={`${OVERLAY_CARD} shrink-0 p-4`}>
              <StickGuidance
                assistLevel={state.assistLevel}
                bindings={bindings}
                deadzone={deadzone}
                expected={state.exercise.expectedInput}
                resolved={state.outcome !== null}
                withinTolerance={
                  state.outcome !== null && state.outcome !== 'timeout'
                    ? state.outcome.withinTolerance
                    : undefined
                }
                onAdvance={state.handleNext}
              />

              {state.outcome ? (
                <div data-pad-result className="mt-4">
                  <FeedbackPanel
                    outcome={state.outcome}
                    expected={state.exercise.expectedInput}
                    onNext={state.handleNext}
                  />
                </div>
              ) : (
                <p className="mt-4 text-center text-sm text-neutral-500">
                  Move the stick toward the target, then release.
                </p>
              )}
            </div>

            <div className={`${OVERLAY_CARD} shrink-0`}>
              <SessionSummary history={correctedHistory} />
            </div>
          </>
        ) : (
          <DynamicOverlayStats state={state} bindings={bindings} deadzone={deadzone} />
        )}
      </div>
    </>
  )
}

/** Isolated so its per-tick zustand subscription re-renders only this small
 * leaf, never `PracticePage` or its `<Scene>`; see `useDynamicFrame`'s own
 * doc comment in `useAirRollTrainingMode.ts`. */
function DynamicOverlayStats({
  state,
  bindings,
  deadzone,
}: {
  state: AirRollTrainingModeState
  bindings: ReturnType<typeof useSettingsStore.getState>['bindings']
  deadzone: number
}) {
  const frame = state.useDynamicFrame()
  const recommended = computeRecommendedInput(frame.orientation, state.dynamicTarget)

  return (
    <div className={`${OVERLAY_CARD} shrink-0 p-4`}>
      <DynamicStats
        bindings={bindings}
        deadzone={deadzone}
        recommended={recommended}
        elapsedMs={frame.elapsedMs}
        withinToleranceMs={frame.withinToleranceMs}
      />
    </div>
  )
}
