import { GamepadButtonIcon } from './GamepadButtonIcon'
import { useControllerId } from '@/input/gamepadIdentity'

export function ControllerMenuHint({ paused }: { paused: boolean }) {
  const id = useControllerId()
  if (!id) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-2 z-50 flex justify-center px-2">
      <div className="flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full bg-neutral-900/90 px-3 py-1 text-[11px] text-white shadow-lg">
        <span>↑ ↓ Navigate</span>
        <span>← → Change</span>
        <span className="inline-flex items-center gap-1">
          <GamepadButtonIcon controllerId={id} className="!h-5 !w-5" /> Confirm
        </span>
        <span className="inline-flex items-center gap-1">
          <GamepadButtonIcon controllerId={id} button="east" className="!h-5 !w-5" />{' '}
          {paused ? 'Resume' : 'Navigation'}
        </span>
        <span>Right stick · Scroll</span>
      </div>
    </div>
  )
}
