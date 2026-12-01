// One period for the whole Analytics page (owner, 01.12.2026: «я для всего хотел бы выбирать промежуток»).
// Whole days of Almaty time, both ends included, kept in the address (?from=&to=) so a link opens the same view.
// The server applies the same rule (AnalyticsPeriod.kt), so the figures of every block agree.

import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

export interface AnalyticsPeriod {
  /** YYYY-MM-DD, Almaty day, included. */
  from: string
  /** YYYY-MM-DD, Almaty day, included. */
  to: string
}

export type PresetId = 'today' | 'd7' | 'd30' | 'd90' | 'all'

/** The first tips on the tills were shown at the very end of August 2026. */
export const LAUNCH_DAY = '2026-08-31'
export const DEFAULT_PRESET: PresetId = 'd30'
const MAX_DAYS = 366
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

export const PRESETS: readonly { id: PresetId; labelKey: string; days?: number }[] = [
  { id: 'today', labelKey: 'an.today', days: 1 },
  { id: 'd7', labelKey: 'an.d7', days: 7 },
  { id: 'd30', labelKey: 'an.d30', days: 30 },
  { id: 'd90', labelKey: 'an.d90', days: 90 },
  { id: 'all', labelKey: 'an.all' },
]

/** Today in Almaty as YYYY-MM-DD, whatever the viewer's own time zone. */
export function almatyToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Almaty',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
}

function validDay(value: string | null | undefined): string | null {
  if (!value || !ISO_DAY.test(value)) return null
  return Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? null : value
}

export function presetPeriod(id: PresetId, today: string): AnalyticsPeriod {
  const preset = PRESETS.find((item) => item.id === id)
  if (!preset?.days) return { from: LAUNCH_DAY, to: today }
  return { from: addDays(today, -(preset.days - 1)), to: today }
}

/** The same rule as the server: missing ends → last 30 days, reversed ends swapped, nothing after today, ≤ a year. */
export function normalizePeriod(
  from: string | null | undefined,
  to: string | null | undefined,
  today: string,
): AnalyticsPeriod {
  let end = validDay(to) ?? today
  if (end > today) end = today
  let start = validDay(from) ?? presetPeriod(DEFAULT_PRESET, end).from
  if (start > today) start = today
  if (start > end) [start, end] = [end, start]
  if (daysBetween(start, end) > MAX_DAYS) start = addDays(end, -(MAX_DAYS - 1))
  return { from: start, to: end }
}

/** Which preset the period is, if any: the button shown as pressed. */
export function matchingPreset(period: AnalyticsPeriod, today: string): PresetId | null {
  const hit = PRESETS.find((item) => {
    const p = presetPeriod(item.id, today)
    return p.from === period.from && p.to === period.to
  })
  return hit?.id ?? null
}

/** «01.12.2026» */
export function ruDay(day: string): string {
  const [year, month, date] = day.split('-')
  return `${date}.${month}.${year}`
}

export function useAnalyticsPeriod(): {
  period: AnalyticsPeriod
  today: string
  setPeriod: (next: AnalyticsPeriod) => void
} {
  const [params, setParams] = useSearchParams()
  const today = almatyToday()
  const rawFrom = params.get('from')
  const rawTo = params.get('to')
  const period = useMemo(() => normalizePeriod(rawFrom, rawTo, today), [rawFrom, rawTo, today])
  const setPeriod = useCallback(
    (next: AnalyticsPeriod) => {
      const normal = normalizePeriod(next.from, next.to, almatyToday())
      setParams(
        (current) => {
          const updated = new URLSearchParams(current)
          updated.set('from', normal.from)
          updated.set('to', normal.to)
          return updated
        },
        { replace: true },
      )
    },
    [setParams],
  )
  return { period, today, setPeriod }
}
