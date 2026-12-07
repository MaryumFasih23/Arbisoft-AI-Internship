import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Priority, TaskInput } from '../types'
import { validateTask } from './validate'

const valid: TaskInput = {
  title: 'Plan the sprint',
  description: 'Pick tickets for next week',
  priority: 'medium',
  dueDate: '2026-06-20',
}

describe('validateTask', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 5, 15, 12))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns no errors for valid input', () => {
    expect(validateTask(valid)).toEqual({})
    expect(validateTask({ ...valid, description: '', dueDate: undefined })).toEqual({})
  })

  it('accepts titles at the length limits and rejects titles past them', () => {
    expect(validateTask({ ...valid, title: 'abc' }).title).toBeUndefined()
    expect(validateTask({ ...valid, title: 'x'.repeat(100) }).title).toBeUndefined()
    expect(validateTask({ ...valid, title: 'x'.repeat(101) }).title).toBe(
      'Title must be 100 characters or fewer.',
    )
  })

  it('allows a due date of today but not yesterday', () => {
    expect(validateTask({ ...valid, dueDate: '2026-06-15' }).dueDate).toBeUndefined()
    expect(validateTask({ ...valid, dueDate: '2026-06-14' }).dueDate).toBe(
      'Due date cannot be in the past.',
    )
  })

  it('rejects an unknown priority', () => {
    const errors = validateTask({ ...valid, priority: 'urgent' as Priority })
    expect(errors).toEqual({ priority: 'Choose a valid priority.' })
  })
})
