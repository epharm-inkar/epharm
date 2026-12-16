// The two periods of a report in plain words: «8–14 декабря по сравнению с 1–7 декабря».

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

function parts(iso: string): [number, number] {
  const [, m, d] = iso.split('-').map(Number)
  return [d, m - 1]
}

export function range(from: string, to: string): string {
  const [d1, m1] = parts(from)
  const [d2, m2] = parts(to)
  if (from === to) return `${d2} ${MONTHS[m2]}`
  return m1 === m2 ? `${d1}–${d2} ${MONTHS[m2]}` : `${d1} ${MONTHS[m1]} – ${d2} ${MONTHS[m2]}`
}

export interface PeriodText {
  now: string
  before: string
  sentence: string
  beforeShort: string
}

export function periodText(r: { days: number; from: string; to: string; previousFrom: string; previousTo: string }): PeriodText {
  const now = range(r.from, r.to)
  const before = range(r.previousFrom, r.previousTo)
  const week = r.days === 7
  return {
    now,
    before,
    sentence: `${week ? 'Неделя' : '28 дней'} ${now} по сравнению с ${week ? 'неделей' : 'такими же 28 днями'} ${before}`,
    beforeShort: week ? 'неделей раньше' : 'за 28 дней до этого',
  }
}
