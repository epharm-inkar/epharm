import { describe, expect, it } from 'vitest'
import { addDays, almatyToday, daysBetween, matchingPreset, normalizePeriod, presetPeriod, ruDay } from './analyticsPeriod'

describe('analytics period', () => {
  it('today is the Almaty day even when UTC is still the day before', () => {
    expect(almatyToday(new Date('2026-11-30T20:30:00Z'))).toBe('2026-12-01')
    expect(almatyToday(new Date('2026-11-30T18:59:00Z'))).toBe('2026-11-30')
  })

  it('presets end today; «С запуска» starts at the first tips', () => {
    expect(presetPeriod('today', '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-01' })
    expect(presetPeriod('d7', '2026-12-01')).toEqual({ from: '2026-11-25', to: '2026-12-01' })
    expect(presetPeriod('d30', '2026-12-01')).toEqual({ from: '2026-11-02', to: '2026-12-01' })
    expect(presetPeriod('all', '2026-12-01')).toEqual({ from: '2026-08-31', to: '2026-12-01' })
    expect(matchingPreset({ from: '2026-11-25', to: '2026-12-01' }, '2026-12-01')).toBe('d7')
    expect(matchingPreset({ from: '2026-11-24', to: '2026-12-01' }, '2026-12-01')).toBeNull()
  })

  it('normalises like the server: default 30 days, swap, nothing after today, at most a year', () => {
    expect(normalizePeriod(null, null, '2026-12-01')).toEqual({ from: '2026-11-02', to: '2026-12-01' })
    expect(normalizePeriod('2026-11-05', '2026-11-01', '2026-12-01')).toEqual({ from: '2026-11-01', to: '2026-11-05' })
    expect(normalizePeriod('2026-11-28', '2027-02-01', '2026-12-01')).toEqual({ from: '2026-11-28', to: '2026-12-01' })
    expect(normalizePeriod('garbage', '2026-13-45', '2026-12-01')).toEqual({ from: '2026-11-02', to: '2026-12-01' })
    expect(daysBetween(normalizePeriod('2020-01-01', '2026-12-01', '2026-12-01').from, '2026-12-01')).toBe(366)
  })

  it('day arithmetic crosses months and years; dates read the Russian way', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(daysBetween('2026-11-01', '2026-11-03')).toBe(3)
    expect(ruDay('2026-12-01')).toBe('01.12.2026')
  })
})
