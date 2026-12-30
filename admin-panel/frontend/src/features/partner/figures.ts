import { lessonGroups } from '@/features/learner/course/lessonGroups'
import type { PartnerDay, PartnerLesson } from './partner-api'

export function share(part: number, whole: number): number {
  return whole === 0 ? 0 : (part * 100) / whole
}

/** «4,2%» under ten, «43%» above: a small share must not turn into a round zero. */
export function percent(part: number, whole: number): string {
  if (whole === 0) return '0%'
  const value = share(part, whole)
  return `${value.toLocaleString('ru-RU', { maximumFractionDigits: value < 10 ? 1 : 0 })}%`
}

export function plural(count: number, one: string, few: string, many: string): string {
  const tens = count % 100
  const ones = count % 10
  if (tens >= 11 && tens <= 14) return many
  if (ones === 1) return one
  return ones >= 2 && ones <= 4 ? few : many
}

export interface LessonRow {
  id: string
  number: number
  title: string
  opened: number
  finished: number
  averageScore: number | null
  averageAttempts: number | null
}

/** A video and its mini-test are one lesson to a person: the lesson is passed when the test is. */
export function lessonRows(lessons: readonly PartnerLesson[]): LessonRow[] {
  const { numberOf, joined } = lessonGroups(lessons)
  const rows: LessonRow[] = []
  for (const lesson of lessons) {
    const { id, title, opened, finished, averageScore, averageAttempts } = lesson
    const last = rows.at(-1)
    if (joined[id] && last) {
      rows[rows.length - 1] = {
        ...last,
        finished: Math.min(last.finished, finished),
        averageScore: averageScore ?? last.averageScore,
        averageAttempts: averageAttempts ?? last.averageAttempts,
      }
    } else rows.push({ id, number: numberOf[id], title, opened, finished, averageScore, averageAttempts })
  }
  return rows
}

export type ChartSpan = 'month' | 'all'

export interface ChartBar {
  /** First and last day of the bar; the same day unless the bar is a week. */
  from: string
  to: string
  started: number
  passed: number
}

const MONTH_DAYS = 30
const MAX_DAY_BARS = 45

const parse = (date: string) => new Date(`${date}T00:00:00Z`)
const text = (date: Date) => date.toISOString().slice(0, 10)

function monday(date: string): string {
  const day = parse(date)
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  return text(day)
}

/** A month by days; the whole time by days while they fit, then by weeks from Monday. */
export function chartBars(days: readonly PartnerDay[], span: ChartSpan): ChartBar[] {
  const shown = span === 'month' ? days.slice(-MONTH_DAYS) : days
  if (shown.length <= MAX_DAY_BARS)
    return shown.map(({ date, started, passed }) => ({ from: date, to: date, started, passed }))
  const weeks = new Map<string, ChartBar>()
  for (const { date, started, passed } of shown) {
    const key = monday(date)
    const week = weeks.get(key)
    weeks.set(
      key,
      week
        ? { ...week, to: date, started: week.started + started, passed: week.passed + passed }
        : { from: date, to: date, started, passed },
    )
  }
  return [...weeks.values()]
}

export function dayLabel(date: string): string {
  return parse(date).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '')
}

export function barLabel(bar: ChartBar): string {
  return bar.from === bar.to ? dayLabel(bar.from) : `${dayLabel(bar.from)} – ${dayLabel(bar.to)}`
}

/** The top of the axis: a round number not below the highest bar, even so that its half is whole. */
export function axisTop(highest: number): number {
  if (highest <= 2) return 2
  const power = 10 ** Math.floor(Math.log10(highest))
  const step = [1, 2, 4, 5, 6, 8, 10].find((candidate) => {
    const top = candidate * power
    return top >= highest && top % 2 === 0
  })
  return (step ?? 10) * power
}
