// Numbers as people read them: «3,8 млн ₸», «+12,5%». Pure, tested in studio.test.ts.

export function growth(now: number, before: number): number | null {
  if (!before || before <= 0) return null
  return Math.round(((now - before) / before) * 1000) / 10
}

const one = (v: number) => v.toLocaleString('ru-RU', { maximumFractionDigits: 1 })

export function money(tenge: number): string {
  const abs = Math.abs(tenge)
  const sign = tenge < 0 ? '−' : ''
  if (abs >= 1e9) return `${sign}${one(abs / 1e9)} млрд ₸`
  if (abs >= 1e6) return `${sign}${one(abs / 1e6)} млн ₸`
  return `${sign}${Math.round(abs).toLocaleString('ru-RU')} ₸`
}

export function signed(p: number | null): string {
  if (p === null) return '—'
  if (p > 0) return `+${one(p)}%`
  if (p < 0) return `−${one(-p)}%`
  return '0%'
}

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

/** Growth → the colour of its number on the light page: red for a fall past 2%, green for growth past 2%, grey otherwise. */
export function growthColor(p: number | null): string {
  if (p === null) return '#98a2b3'
  if (p <= -2) return '#b42318'
  if (p >= 2) return '#067647'
  return '#475467'
}
