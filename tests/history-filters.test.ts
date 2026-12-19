import { describe, expect, it } from 'vitest'
import { asRange, authorOptions, filterQuery, rangeSince } from '../src/state/history-filters.state'

describe('rangeSince', () => {
  it.each([
    ['month', '2026-03-31', '2026-02-28'],
    ['month', '2028-03-31', '2028-02-29'],
    ['month', '2026-05-31', '2026-04-30'],
    ['month', '2026-01-15', '2025-12-15'],
    ['year', '2028-02-29', '2027-02-28'],
    ['year', '2026-03-31', '2025-03-31'],
    ['week', '2026-03-10', '2026-03-03'],
    ['day', '2026-03-01', '2026-02-28'],
  ] as const)('starts last %s from %s on %s at the same local time', (range, from, to) => {
    const now = new Date(`${from}T13:14:15.123`)
    const expected = new Date(`${to}T13:14:15.123`)
    expect(rangeSince(range, now)).toBe(expected.toISOString())
  })

  it('leaves the start open for all time', () => {
    expect(rangeSince('all')).toBeUndefined()
  })
})

describe('history filters', () => {
  it('accepts known ranges and defaults to all time', () => {
    expect(asRange('month')).toBe('month')
    expect(asRange('quarter')).toBe('all')
    expect(asRange(undefined)).toBe('all')
  })

  it('omits default filters from the route query', () => {
    expect(filterQuery('', 'all')).toEqual({})
    expect(filterQuery('bob', 'all')).toEqual({ author: 'bob' })
    expect(filterQuery('', 'week')).toEqual({ range: 'week' })
    expect(filterQuery('bob', 'year')).toEqual({ author: 'bob', range: 'year' })
  })

  it('includes a selected author exactly once even when missing from the list', () => {
    const authors = ['alice', 'bob']
    expect(authorOptions(authors, 'carol')).toEqual(['carol', 'alice', 'bob'])
    expect(authorOptions(authors, 'bob')).toEqual(authors)
    expect(authorOptions(authors, '')).toEqual(authors)
  })
})
