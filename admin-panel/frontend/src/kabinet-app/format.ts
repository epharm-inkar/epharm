// Numbers and dates the way people in the network say them.

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const NB = '\u00a0'

const grouped = (v: number, digits = 0) =>
  new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits }).format(v)

export function money(tenge: number): string {
  const abs = Math.abs(tenge)
  const sign = tenge < 0 ? '−' : ''
  if (abs >= 1e9) return `${sign}${grouped(abs / 1e9, 2)}${NB}млрд${NB}₸`
  if (abs >= 1e6) return `${sign}${grouped(abs / 1e6, 1)}${NB}млн${NB}₸`
  if (abs >= 1e5) return `${sign}${grouped(abs / 1e3)}${NB}тыс.${NB}₸`
  return `${sign}${grouped(abs)}${NB}₸`
}

export const count = (v: number) => grouped(v)

/** Change in percent; null when there is nothing to compare with. */
export const change = (now: number, before: number): number | null => (before > 0 ? ((now - before) / before) * 100 : null)

export function signed(pct: number | null): string {
  if (pct === null) return '—'
  const v = Math.abs(pct) >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10
  if (v === 0) return '0%'
  return `${v > 0 ? '+' : '−'}${grouped(Math.abs(v), 1)}%`
}

export const share = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 100) : null)
export const percent = (v: number | null) => (v === null ? '—' : `${v}%`)
export const stars = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(1).replace('.', ','))

/** «Магний B6, Кальций» inside a sentence: «магний B6, кальций». */
export const inWords = (names: string[]) => names.map((m) => m.charAt(0).toLowerCase() + m.slice(1)).join(', ')

export function plural(n: number, one: string, few: string, many: string): string {
  const d = Math.abs(n) % 100
  const u = d % 10
  if (d > 10 && d < 20) return many
  if (u === 1) return one
  return u >= 2 && u <= 4 ? few : many
}

const parts = (iso: string) => iso.slice(0, 10).split('-').map(Number) as [number, number, number]

export function day(iso: string): string {
  const [, m, d] = parts(iso)
  return `${d}${NB}${MONTHS[m - 1]}`
}

export function period(from: string, to: string): string {
  const [, m1, d1] = parts(from)
  const [, m2, d2] = parts(to)
  return m1 === m2 ? `${d1}–${d2}${NB}${MONTHS[m2 - 1]}` : `${d1}${NB}${MONTHS[m1 - 1]} – ${d2}${NB}${MONTHS[m2 - 1]}`
}

const ALMATY = { timeZone: 'Asia/Almaty' } as const

/** A moment of time as people name it: today, yesterday or the date. */
export function when(at: string, now = new Date()): string {
  const date = new Date(at)
  const key = (d: Date) => d.toLocaleDateString('en-CA', ALMATY)
  const time = date.toLocaleTimeString('ru-RU', { ...ALMATY, hour: '2-digit', minute: '2-digit' })
  if (key(date) === key(now)) return `сегодня в ${time}`
  if (key(date) === key(new Date(now.getTime() - 86_400_000))) return `вчера в ${time}`
  return `${day(key(date))} в ${time}`
}

export const today = (now = new Date()) => now.toLocaleDateString('en-CA', ALMATY)

export function addDays(iso: string, n: number): string {
  const [y, m, d] = parts(iso)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
export const weekday = (iso: string) => {
  const [y, m, d] = parts(iso)
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
}

export function ago(hours: number): string {
  if (hours < 1) return 'меньше часа'
  if (hours < 24) return `${hours} ${plural(hours, 'час', 'часа', 'часов')}`
  const d = Math.floor(hours / 24)
  return `${d} ${plural(d, 'день', 'дня', 'дней')}`
}

/** «+7 701 123-45-67» from 77011234567. */
export function phone(digits: string): string {
  const m = /^7(\d{3})(\d{3})(\d{2})(\d{2})$/.exec(digits)
  return m ? `+7 ${m[1]} ${m[2]}-${m[3]}-${m[4]}` : digits
}

/** Keeps the initials beside the surname: «Бермагамбетова А. У.» never breaks before «У.». */
export const glue = (name: string) => name.replace(/ (?=\p{Lu}\.)/gu, '\u00a0')
