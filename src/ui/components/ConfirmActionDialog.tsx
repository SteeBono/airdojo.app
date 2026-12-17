import { GameButton } from './GameButton'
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
      className="game-confirm-dialog"
    >
      <h2 id={id} className="game-result-title">
        {title}
      </h2>
      <p className="game-option-copy mt-2">{description}</p>
      <div className="mt-5 grid gap-2">
        <GameButton
          ref={cancelRef}
          data-pad-cancel
          type="button"
          onClick={onCancel}
          className="group"
        >
          Cancel
          {controllerId && (
            <GamepadButtonIcon
              controllerId={controllerId}
              className="hidden !h-5 !w-5 group-focus:inline-block"
            />
          )}
        </GameButton>
        <GameButton type="button" onClick={onConfirm} variant="danger" className="group">
          {confirmLabel}
          {controllerId && (
            <GamepadButtonIcon
              controllerId={controllerId}
              className="hidden !h-5 !w-5 group-focus:inline-block"
            />
          )}
        </GameButton>
      </div>
    </dialog>
  )
}
