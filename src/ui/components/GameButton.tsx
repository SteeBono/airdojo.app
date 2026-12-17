import type { ComponentPropsWithRef } from 'react'

type GameButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: 'secondary' | 'primary' | 'danger'
}

/** A native button with shared game styling and standard focus/activation semantics. */
export function GameButton({
  variant = 'secondary',
  className = '',
  type = 'button',
  ...props
}: GameButtonProps) {
  return (
    <button {...props} type={type} className={`game-button game-button--${variant} ${className}`} />
  )
}
