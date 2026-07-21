import { describe, it, expect } from 'vitest'
import { reformatDate } from '../../../src/helpers/dateTimeFunctions.js'

// Output is locale/timezone dependent (it uses the runtime's Intl settings), so
// these assertions stay loose: they check the date is parsed and rendered, not
// an exact string.
describe('reformatDate', () => {
  it('formats an ISO date into a non-empty string containing the year', () => {
    const out = reformatDate('2024-06-15T12:00:00Z')
    expect(typeof out).toBe('string')
    expect(out).toContain('2024')
  })

  it('accepts a Date instance as well as a string', () => {
    expect(reformatDate(new Date('2024-06-15T12:00:00Z'))).toContain('2024')
  })

  it('renders distinct output for distinct dates', () => {
    expect(reformatDate('2024-06-15T12:00:00Z')).not.toBe(reformatDate('2023-06-15T12:00:00Z'))
  })
})
