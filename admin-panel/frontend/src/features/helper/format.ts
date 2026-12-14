// Numbers as people read them: «3,8 млн ₸», «+12,5%». Pure, tested in format.test.ts.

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

/** −30%…+30% → a tone of the growth scale; anything past ±30% is the extreme. */
export type Tone = 'down3' | 'down2' | 'down1' | 'flat' | 'up1' | 'up2' | 'up3' | 'none'

export function tone(p: number | null): Tone {
  if (p === null) return 'none'
  if (p <= -15) return 'down3'
  if (p <= -7) return 'down2'
  if (p <= -2) return 'down1'
  if (p < 2) return 'flat'
  if (p < 7) return 'up1'
  if (p < 15) return 'up2'
  return 'up3'
}

export function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

export function pharmacyLabel(p: { number: string; city: string; address: string; name: string }): string {
  const place = [p.city, p.address].filter(Boolean).join(', ')
  return place || p.name
}
