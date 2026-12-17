import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRef } from 'react'
import { GameButton } from './GameButton'

afterEach(cleanup)

describe('game button', () => {
  it('preserves selected state, focus ref and click handler', () => {
    const onClick = vi.fn()
    const ref = createRef<HTMLButtonElement>()
    render(
      <GameButton ref={ref} aria-pressed={true} onClick={onClick}>
        Left
      </GameButton>,
    )
    const button = screen.getByRole('button', { name: 'Left', pressed: true })
    expect(button).toHaveClass('game-button', 'game-button--secondary')
    expect(ref.current).toBe(button)
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('retains native disabled behavior and does not submit forms by default', () => {
    const onClick = vi.fn()
    render(
      <GameButton disabled variant="primary" onClick={onClick}>
        Retry
      </GameButton>,
    )
    const button = screen.getByRole('button', { name: 'Retry' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('type', 'button')
    fireEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })
})
