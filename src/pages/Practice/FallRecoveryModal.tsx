import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useControllerId } from '@/input/gamepadIdentity'
import { requestGameplayRelease } from '@/input/gameplayInput'
import type { NativeMapRuntimeStatus } from '@/physics/nativeMapRuntime'
import { GamepadButtonIcon } from '@/components/GamepadButtonIcon'

export type RecoveryChoice = 'retry' | 'restart' | 'continue'

interface FallRecoveryModalProps {
  status: NativeMapRuntimeStatus
  fallCount: number
  onAction: (action: RecoveryChoice) => void
}

const CHOICES: readonly RecoveryChoice[] = ['retry', 'restart', 'continue']

/** A native modal dialog blocks background controls while the driver pauses simulation.
 * Standard gamepad D-pad/stick navigation and A/Cross confirmation do not depend on car bindings. */
export function FallRecoveryModal({ status, fallCount, onAction }: FallRecoveryModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([])
  const [selected, setSelected] = useState(0)
  const actionSentRef = useRef(false)
  const controllerId = useControllerId()
  const onActionRef = useRef(onAction)
  useLayoutEffect(() => {
    onActionRef.current = onAction
  }, [onAction])

  const choose = (choice: RecoveryChoice) => {
    if (actionSentRef.current) return
    actionSentRef.current = true
    requestGameplayRelease()
    onActionRef.current(choice)
  }

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  useEffect(() => {
    buttonRefs.current[selected]?.focus()
  }, [selected])

  const labels = [
    status.safeCheckpointOrder === 0
      ? 'Retry from start platform'
      : `Retry from checkpoint ${status.safeCheckpointOrder}`,
    'Restart course',
    'Continue driving',
  ]

  return (
    <dialog
      ref={dialogRef}
      data-pad-dialog
      aria-labelledby="rings-fall-title"
      aria-describedby="rings-fall-description"
      onCancel={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          setSelected(
            (value) =>
              (value + (event.key === 'ArrowUp' ? -1 : 1) + CHOICES.length) % CHOICES.length,
          )
        }
      }}
      className="pointer-events-auto fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-neutral-200 bg-white p-6 text-neutral-900 shadow-2xl backdrop:bg-black/60"
    >
      <h2 id="rings-fall-title" className="text-center text-xl font-bold">
        You fell!
      </h2>
      <p id="rings-fall-description" className="mt-1 text-center text-sm text-neutral-500">
        Take your time. The course is paused until you choose what to do.
      </p>
      <dl className="my-5 grid grid-cols-3 gap-2 text-center">
        {[
          { label: 'Rings', value: `${status.checkpointsPassed}/${status.totalCheckpoints}` },
          { label: 'Time', value: `${status.elapsedSec.toFixed(1)} s` },
          { label: 'Falls', value: String(fallCount) },
        ].map(({ label, value }) => (
          <div key={label} className="rounded-lg bg-neutral-100 p-2">
            <dt className="text-xs text-neutral-500">{label}</dt>
            <dd className="mt-1 text-base font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2">
        {CHOICES.map((choice, index) => (
          <button
            key={choice}
            data-pad-primary={index === 0 ? '' : undefined}
            ref={(element) => {
              buttonRefs.current[index] = element
            }}
            type="button"
            onFocus={() => setSelected(index)}
            onClick={() => choose(choice)}
            className={`rounded-lg border px-3 py-3 text-sm font-medium outline-none ${
              selected === index
                ? 'border-blue-600 bg-blue-600 text-white ring-2 ring-blue-300 ring-offset-2'
                : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
            }`}
          >
            <span className="flex items-center justify-center gap-2">
              {labels[index]}

              {controllerId && selected === index && (
                <GamepadButtonIcon controllerId={controllerId} button="south" />
              )}
            </span>
          </button>
        ))}
      </div>
      <p className="mt-4 flex flex-wrap items-center justify-center gap-1.5 text-xs text-neutral-500">
        {controllerId ? (
          <>
            <span>D-pad / Stick to select ·</span>

            <GamepadButtonIcon
              controllerId={controllerId}
              button="south"
              className="!h-4 !w-4 !text-xs"
            />

            <span>or Enter to confirm</span>
          </>
        ) : (
          <span>↑ ↓ to select · Enter to confirm</span>
        )}
      </p>
      <p className="mt-2 text-center text-xs text-neutral-500">
        Retry keeps your time but returns to the last unlocked platform.
      </p>
    </dialog>
  )
}
