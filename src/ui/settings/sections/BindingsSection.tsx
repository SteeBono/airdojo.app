import { Fragment, useEffect, useRef, useState } from 'react'
import { DEFAULT_BINDINGS, type KeyboardAction, type LogicalButtonAction } from '@/input/bindings'
import { useControllerId } from '@/input/gamepadIdentity'
import { formatKeyboardBinding } from '@/input/keyboardBinding'
import { useKeyboardBindingCapture } from '@/input/useKeyboardBindingCapture'
import { useGamepad } from '@/input/gamepad'
import { useSettingsStore } from '@/state/settingsStore'
import { ConfirmActionDialog } from '@/ui/components/ConfirmActionDialog'
import {
  BINDING_ROWS,
  defaultGamepadLabel,
  gamepadBindingLabel,
  type BindingActionRow,
} from './bindingRows'
import { useSettingInfo } from '@/ui/components/fields/settingInfo'

function BindingCells({
  row,
  keyboard,
  gamepad,
  controllerId,
  capturingKeyboard,
  capturingGamepad,
  listenKeyboard,
  listenGamepad,
}: {
  row: BindingActionRow
  keyboard: string
  gamepad: string
  controllerId: string | null
  capturingKeyboard: boolean
  capturingGamepad: boolean
  listenKeyboard: () => void
  listenGamepad: (() => void) | undefined
}) {
  const info = useSettingInfo({
    title: row.label,
    description: row.description,
    defaultValue: `${formatKeyboardBinding(DEFAULT_BINDINGS.keyboardButtons[row.action])} / ${defaultGamepadLabel(row, controllerId)}`,
    detail: row.axis
      ? 'Gamepad direction follows the driving stick selected in Controller. The keyboard binding can be changed independently.'
      : 'Select either binding to change it. Escape cancels. Start / Options cancels gamepad capture.',
  })
  return (
    <tr {...info}>
      <th scope="row">{row.label}</th>
      <td>
        <button
          type="button"
          className="game-binding-cell"
          aria-label={`${row.label}: keyboard / mouse, ${keyboard}`}
          data-pad-capture={capturingKeyboard ? 'true' : undefined}
          onClick={listenKeyboard}
        >
          <kbd>{capturingKeyboard ? 'Press key / mouse…' : keyboard}</kbd>
        </button>
      </td>
      <td>
        {listenGamepad ? (
          <button
            type="button"
            className="game-binding-cell"
            aria-label={`${row.label}: gamepad, ${gamepad}`}
            data-pad-capture={capturingGamepad ? 'true' : undefined}
            onClick={listenGamepad}
          >
            <kbd>{capturingGamepad ? 'Press button…' : gamepad}</kbd>
          </button>
        ) : (
          <span className="game-binding-axis" title="Configured by driving stick">
            {gamepad}
          </span>
        )}
      </td>
    </tr>
  )
}

export function BindingsSection() {
  const bindings = useSettingsStore((s) => s.bindings)
  const setButtonBinding = useSettingsStore((s) => s.setButtonBinding)
  const setKeyboardBinding = useSettingsStore((s) => s.setKeyboardBinding)
  const resetKeyboardBindings = useSettingsStore((s) => s.resetKeyboardBindings)
  const [capture, setCapture] = useState<
    | { kind: 'gamepad'; action: LogicalButtonAction }
    | { kind: 'keyboard'; action: KeyboardAction }
    | null
  >(null)
  const armed = useRef(false)
  const begin = (next: NonNullable<typeof capture>) => {
    armed.current = false
    setCapture((previous) =>
      previous?.kind === next.kind && previous.action === next.action ? null : next,
    )
  }
  const deadzone = useSettingsStore((s) => s.deadzone)
  const snapshot = useGamepad(bindings, deadzone)
  useEffect(() => {
    if (!capture) return
    if (!snapshot.rawButtonsPressed.some(Boolean)) {
      armed.current = true
      return
    }
    if (!armed.current) return
    // Start/Options is reserved for menus; it cancels capture rather than binding.
    if (snapshot.rawButtonsPressed[9]) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reacting to external gamepad hardware input, not own props/state
      setCapture(null)
      return
    }
    if (capture.kind !== 'gamepad') return
    const index = snapshot.rawButtonsPressed.findIndex(Boolean)
    if (index >= 0) {
      setButtonBinding(capture.action, index)
      setCapture(null)
    }
  }, [capture, snapshot, setButtonBinding])
  useKeyboardBindingCapture(
    capture?.kind === 'keyboard' ? capture.action : null,
    setKeyboardBinding,
    setCapture,
  )
  useEffect(() => {
    if (capture?.kind !== 'gamepad') return
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      setCapture(null)
    }
    const outside = (event: MouseEvent) => {
      if (event.target instanceof Element && !event.target.closest('[data-pad-capture="true"]')) {
        setCapture(null)
      }
    }
    window.addEventListener('keydown', cancel, true)
    window.addEventListener('mousedown', outside, true)
    return () => {
      window.removeEventListener('keydown', cancel, true)
      window.removeEventListener('mousedown', outside, true)
    }
  }, [capture])
  const controllerId = useControllerId()
  const resetGamepadBindings = useSettingsStore((s) => s.resetGamepadBindings)
  const [reset, setReset] = useState<'keyboard' | 'gamepad' | null>(null)
  return (
    <section className="game-bindings">
      <h2 className="game-settings-section-title">Input bindings</h2>
      <p className="game-settings-help">
        Select a cell, then press the new key, mouse button or controller button. Escape cancels.
        Gamepad stick directions are configured in Controller.
      </p>
      <table className="game-binding-table">
        <thead>
          <tr>
            <th scope="col">Action</th>
            <th scope="col">Keyboard / mouse</th>
            <th scope="col">Gamepad</th>
          </tr>
        </thead>
        <tbody>
          {BINDING_ROWS.map((row, index) => {
            const button = row.button
            return (
              <Fragment key={row.action}>
                {BINDING_ROWS[index - 1]?.group !== row.group && (
                  <tr className="game-binding-group">
                    <th colSpan={3}>{row.group}</th>
                  </tr>
                )}
                <BindingCells
                  row={row}
                  controllerId={controllerId}
                  keyboard={formatKeyboardBinding(bindings.keyboardButtons[row.action])}
                  gamepad={
                    button
                      ? gamepadBindingLabel(bindings.buttons[button], controllerId)
                      : `${bindings.stick === 'left' ? 'L' : 'R'} stick ${row.axis}`
                  }
                  capturingKeyboard={capture?.kind === 'keyboard' && capture.action === row.action}
                  capturingGamepad={capture?.kind === 'gamepad' && capture.action === button}
                  listenKeyboard={() => begin({ kind: 'keyboard', action: row.action })}
                  listenGamepad={
                    button ? () => begin({ kind: 'gamepad', action: button }) : undefined
                  }
                />
              </Fragment>
            )
          })}
        </tbody>
      </table>
      <div className="game-binding-reset">
        <button
          type="button"
          className="game-choice"
          onClick={() => {
            setCapture(null)
            setReset('keyboard')
          }}
        >
          Restore keyboard &amp; mouse defaults
        </button>
        <button
          type="button"
          className="game-choice"
          onClick={() => {
            setCapture(null)
            setReset('gamepad')
          }}
        >
          Restore gamepad button defaults
        </button>
      </div>
      {reset && (
        <ConfirmActionDialog
          title="Restore bindings?"
          description={
            reset === 'keyboard'
              ? 'Only keyboard and mouse bindings will be reset.'
              : 'Only gamepad button bindings will be reset. Your driving stick and sensitivity stay unchanged.'
          }
          confirmLabel="Restore bindings"
          onCancel={() => setReset(null)}
          onConfirm={() => {
            if (reset === 'keyboard') resetKeyboardBindings()
            else resetGamepadBindings()
            setReset(null)
          }}
        />
      )}
    </section>
  )
}
