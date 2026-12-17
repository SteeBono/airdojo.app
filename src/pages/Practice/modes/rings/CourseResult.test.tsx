import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CourseResult } from './CourseResult'
import type { NativeMapRuntimeStatus } from '@/physics/nativeMapRuntime'

afterEach(cleanup)

const status: NativeMapRuntimeStatus = {
  checkpointsPassed: 12,
  safeCheckpointOrder: 11,
  started: true,
  totalCheckpoints: 12,
  elapsedSec: 42.25,
  completed: true,
  withinTime: null,
}

describe('course result', () => {
  it('displays actual runtime statistics and keeps the existing restart callback', () => {
    const restart = vi.fn()
    render(
      <MemoryRouter>
        <CourseResult name="First Flight" status={status} fallCount={2} onRestart={restart} />
      </MemoryRouter>,
    )
    expect(screen.getByText('42.25 s')).toBeInTheDocument()
    expect(screen.getByText('12 / 12')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()
    expect(screen.queryByText('Within time')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Course results' })).toHaveAttribute(
      'data-pad-result',
    )
    expect(screen.getByRole('link', { name: 'Change course' })).toHaveAttribute(
      'href',
      '/play/rings',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Restart course' }))
    expect(restart).toHaveBeenCalledOnce()
  })

  it('shows the runtime time-limit result rather than inferring a score', () => {
    render(
      <MemoryRouter>
        <CourseResult
          name="First Flight"
          status={{ ...status, withinTime: false }}
          fallCount={0}
          onRestart={() => {}}
        />
      </MemoryRouter>,
    )
    expect(screen.getByText('Over time')).toBeInTheDocument()
  })
})
