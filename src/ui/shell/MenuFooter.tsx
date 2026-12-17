import { GamepadButtonIcon } from '@/ui/components/GamepadButtonIcon'
import { useControllerId } from '@/input/gamepadIdentity'
import { useMenuInput } from '@/ui/navigation/menuInput'

export function MenuFooter({
  paused,
  home,
  spatial,
}: {
  paused: boolean
  home: boolean
  spatial: boolean
}) {
  const controller = useControllerId()
  const input = useMenuInput()
  const gamepad = input === 'gamepad' && controller !== null
  return (
    <footer className="game-menu-footer" aria-label="Menu controls">
      {gamepad ? (
        <>
          <span>D-Pad / Stick · Navigate</span>
          <span>
            <GamepadButtonIcon controllerId={controller} className="!h-6 !w-6" /> Select
          </span>
          {!home && (
            <span>
              <GamepadButtonIcon controllerId={controller} button="east" className="!h-6 !w-6" />{' '}
              {paused ? 'Resume' : 'Back'}
            </span>
          )}
        </>
      ) : input === 'mouse' ? (
        <>
          <span>Mouse · Select</span>
          {!home && (
            <span>
              <kbd>Esc</kbd> {paused ? 'Resume' : 'Back'}
            </span>
          )}
        </>
      ) : (
        <>
          <span>
            <kbd>{spatial ? '↑ ↓ ← →' : 'Tab'}</kbd> Navigate
          </span>
          <span>
            <kbd>Enter</kbd> Select
          </span>
          {!home && (
            <span>
              <kbd>Esc</kbd> {paused ? 'Resume' : 'Back'}
            </span>
          )}
        </>
      )}
    </footer>
  )
}
