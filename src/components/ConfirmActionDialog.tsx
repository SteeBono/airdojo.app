import { useEffect, useId, useRef } from 'react'
import { GamepadButtonIcon } from './GamepadButtonIcon'
import { useControllerId } from '@/input/gamepadIdentity'

interface ConfirmActionDialogProps {
  title: string
  description: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmActionDialog({
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
}: ConfirmActionDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const id = useId()
  const controllerId = useControllerId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    cancelRef.current?.focus()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      data-pad-dialog
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
      className="pointer-events-auto fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl bg-white p-5 text-neutral-900 shadow-xl backdrop:bg-black/60"
    >
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      <p className="mt-2 text-sm text-neutral-600">{description}</p>
      <div className="mt-5 grid gap-2">
        <button
          ref={cancelRef}
          data-pad-cancel
          type="button"
          onClick={onCancel}
          className="group flex items-center justify-center gap-2 rounded-lg border border-neutral-300 px-3 py-2 text-sm"
        >
          Cancel
          {controllerId && (
            <GamepadButtonIcon
              controllerId={controllerId}
              className="hidden !h-5 !w-5 group-focus:inline-block"
            />
          )}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="group flex items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white"
        >
          {confirmLabel}
          {controllerId && (
            <GamepadButtonIcon
              controllerId={controllerId}
              className="hidden !h-5 !w-5 group-focus:inline-block"
            />
          )}
        </button>
      </div>
    </dialog>
  )
}
