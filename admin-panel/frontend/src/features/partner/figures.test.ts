import { describe, expect, it } from 'vitest'
import { demoReport } from './demo'
import { axisTop, chartBars, lessonRows, percent, plural } from './figures'
import type { PartnerDay, PartnerLesson } from './partner-api'

const days = (count: number, from = '2026-11-02'): PartnerDay[] =>
  Array.from({ length: count }, (_, index) => ({
    date: new Date(Date.parse(from) + index * 86_400_000).toISOString().slice(0, 10),
    started: 2,
    passed: 1,
  }))
const lesson = (id: string, kind: PartnerLesson['kind'], finished: number, averageScore: number | null = null): PartnerLesson => ({
  id, title: id, kind, opened: 10, finished, averageScore, averageAttempts: averageScore === null ? null : 1.5,
})

describe('figures of the course cabinet', () => {
  it('keeps small shares visible and survives an empty course', () => {
    expect([percent(0, 0), percent(1, 250), percent(43, 100), percent(5, 5)]).toEqual(['0%', '0,4%', '43%', '100%'])
    expect([1, 2, 5, 11, 21].map((count) => plural(count, 'a', 'b', 'c'))).toEqual(['a', 'b', 'c', 'c', 'a'])
  })

  it('shows days while they fit and weeks from Monday after that, losing nobody', () => {
    expect(chartBars(days(100), 'month')).toHaveLength(30)
    expect(chartBars(days(40), 'all')).toHaveLength(40)
    const weeks = chartBars(days(100), 'all')
    expect(weeks).toHaveLength(15)
    expect(weeks[0]).toEqual({ from: '2026-11-02', to: '2026-11-08', started: 14, passed: 7 })
    expect(weeks.reduce((sum, week) => sum + week.passed, 0)).toBe(100)
    expect(chartBars([], 'all')).toEqual([])
  })

  it('puts the axis over the highest bar with a whole half', () => {
    for (const highest of [0, 1, 3, 7, 10, 11, 47, 99, 101, 950]) {
      const top = axisTop(highest)
      expect(top).toBeGreaterThanOrEqual(highest)
      expect(top % 2).toBe(0)
    }
  })

  it('joins a mini-test to its lesson: the lesson is finished when the test is', () => {
    const rows = lessonRows([lesson('video', 'video', 9), lesson('check', 'quiz', 7, 90), lesson('final', 'test', 5, 84)])
    expect(rows.map((row) => [row.number, row.title, row.finished, row.averageScore])).toEqual([
      [1, 'video', 7, 90],
      [2, 'final', 5, 84],
    ])
  })
})

describe('the example', () => {
  it('adds up: cities, pharmacies and days give the same people as the total', () => {
    const report = demoReport(new Date('2026-12-30T06:00:00Z'))
    const { assigned, started, passed } = report.counts
    for (const places of [report.cities, report.pharmacies]) {
      expect(places.reduce((sum, place) => sum + place.counts.assigned, 0)).toBe(assigned)
      expect(places.reduce((sum, place) => sum + place.counts.passed, 0)).toBe(passed)
    }
    expect(report.days.reduce((sum, day) => sum + day.passed, 0)).toBe(passed)
    expect(report.days.reduce((sum, day) => sum + day.started, 0)).toBe(started)
    expect(report.lessons.at(-1)?.finished).toBe(passed)
    expect(report.certificates).toBe(passed)
    expect(demoReport().counts).toEqual(report.counts)
  })
})
