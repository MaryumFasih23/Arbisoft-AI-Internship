import { describe, expect, it } from 'vitest'
import { formatDay } from './formatDate'

describe('formatDay', () => {
  const now = new Date(2026, 11, 10, 15, 0)

  it('labels today and yesterday by name', () => {
    expect(formatDay(new Date(2026, 11, 10, 8, 0).toISOString(), now)).toBe('Today')
    expect(formatDay(new Date(2026, 11, 9, 23, 0).toISOString(), now)).toBe('Yesterday')
  })

  it('uses a short date for older messages', () => {
    expect(formatDay(new Date(2026, 11, 1).toISOString(), now)).not.toMatch(/Today|Yesterday/)
  })
})
