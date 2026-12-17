import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ProgressPage } from './ProgressPage'
import { CURATED_COURSES } from '@/maps/courses/registry'
import { saveCourseRecord } from '@/persistence/courseRecords'

vi.mock('@/persistence/repository', () => ({
  getAllAttempts: vi.fn(async () => []),
  clearAttempts: vi.fn(async () => undefined),
}))
afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('training progress', () => {
  it('shows rings records even without graded attempts', async () => {
    const map = CURATED_COURSES[0]!.map
    saveCourseRecord(map, { elapsedSec: 42.25, fallCount: 2 })
    render(
      <MemoryRouter>
        <ProgressPage />
      </MemoryRouter>,
    )
    expect(await screen.findByText(/No graded attempts recorded yet/)).toBeInTheDocument()
    expect(screen.getByText('42.25 s')).toBeInTheDocument()
    expect(screen.getByText('2 falls')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Play' })).toHaveLength(CURATED_COURSES.length)
  })
})
