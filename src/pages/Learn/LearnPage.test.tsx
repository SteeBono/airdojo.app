import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LearnPage } from './LearnPage'

vi.mock('./OrientationLessonScene', () => ({
  OrientationLessonScene: () => <div data-testid="orientation-scene" />,
}))

afterEach(cleanup)

describe('Learn scene lifecycle', () => {
  it('mounts the 3D scene only on the final lesson and unmounts it when leaving', async () => {
    render(<LearnPage />)
    expect(screen.queryByTestId('orientation-scene')).not.toBeInTheDocument()
    const topic = screen.getByRole('spinbutton', { name: 'Go to topic number' })
    fireEvent.change(topic, { target: { value: '20' } })
    fireEvent.blur(topic)
    expect(await screen.findByTestId('orientation-scene')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Previous topic' }))
    expect(screen.queryByTestId('orientation-scene')).not.toBeInTheDocument()
  })
})
