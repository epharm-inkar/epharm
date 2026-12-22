import { describe, expect, it } from 'vitest'
import { newYearSeason } from './newYear'

describe('newYearSeason', () => {
  it.each([
    ['2026-12-14T18:59:59Z', null],
    ['2026-12-14T19:00:00Z', { year: 2027, daysLeft: 17 }],
    ['2026-12-22T06:00:00Z', { year: 2027, daysLeft: 10 }],
    ['2026-12-31T18:59:59Z', { year: 2027, daysLeft: 1 }],
    ['2026-12-31T19:00:00Z', { year: 2027, daysLeft: 0 }],
    ['2027-01-10T18:59:59Z', { year: 2027, daysLeft: 0 }],
    ['2027-01-10T19:00:00Z', null],
    ['2027-07-01T00:00:00Z', null],
  ])('at %s', (at, expected) => {
    expect(newYearSeason(new Date(at))).toEqual(expected)
  })
})
