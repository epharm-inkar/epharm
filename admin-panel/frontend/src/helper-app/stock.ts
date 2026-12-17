// What an opened product says about its pharmacies (Sasha 17.12.2026: «это не продаётся хуёво или потому что закончилось»).
// Pure, tested in studio.test.ts.

import type { HelperProductPharmacy, HelperProductReport } from './api'
import { plural } from './format'

/** selling: in stock and sold this period; idle: in stock, no sale this period; out: sold before, none now; never: neither. */
export type Availability = 'selling' | 'idle' | 'out' | 'never'

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  selling: 'Есть, продаётся',
  idle: 'Есть, но не продаётся',
  out: 'Закончился',
  never: 'Не было',
}

export function availability(p: HelperProductPharmacy): Availability {
  if (p.stock > 0) return p.amount > 0 ? 'selling' : 'idle'
  return p.lastSale ? 'out' : 'never'
}

export interface StockCity {
  city: string
  list: HelperProductPharmacy[]
  withStock: number
  out: number
  idle: number
  amount: number
  amountBefore: number
}

/** Pharmacies by city; cities with the most pharmacies left without the product first. */
export function stockCities(pharmacies: HelperProductPharmacy[]): StockCity[] {
  const by = new Map<string, HelperProductPharmacy[]>()
  pharmacies.forEach((p) => {
    const city = p.city || 'Город не указан'
    by.set(city, [...(by.get(city) ?? []), p])
  })
  return [...by.entries()]
    .map(([city, list]) => ({
      city,
      list: [...list].sort((a, b) => ORDER[availability(a)] - ORDER[availability(b)] || b.amountBefore - a.amountBefore),
      withStock: list.filter((p) => p.stock > 0).length,
      out: list.filter((p) => availability(p) === 'out').length,
      idle: list.filter((p) => availability(p) === 'idle').length,
      amount: list.reduce((s, p) => s + p.amount, 0),
      amountBefore: list.reduce((s, p) => s + p.amountBefore, 0),
    }))
    .sort((a, b) => b.out - a.out || b.amountBefore - a.amountBefore || a.city.localeCompare(b.city, 'ru'))
}

const ORDER: Record<Availability, number> = { out: 0, idle: 1, selling: 2, never: 3 }

export interface StockVerdict {
  /** out: it ran out; idle: it is there and does not sell; demand: it is almost everywhere, people buy less; none: no stock read yet. */
  kind: 'out' | 'idle' | 'demand' | 'none'
  text: string
  counts: Record<Availability, number>
}

/** One sentence the meeting can act on, from the counts of the pharmacies that ever had the product. */
export function stockVerdict(r: Pick<HelperProductReport, 'stockReadAt' | 'pharmacies'>): StockVerdict {
  const counts: Record<Availability, number> = { selling: 0, idle: 0, out: 0, never: 0 }
  r.pharmacies.forEach((p) => {
    counts[availability(p)] += 1
  })
  const had = counts.selling + counts.idle + counts.out
  const ph = (n: number) => `${n} ${plural(n, 'аптеке', 'аптеках', 'аптеках')}`
  if (!r.stockReadAt) return { kind: 'none', text: 'Остатки из Стандарт-Н ещё не загружены: видна только последняя продажа', counts }
  if (had === 0) return { kind: 'out', text: 'Ни в одной аптеке его нет и за три месяца не продавали', counts }
  if (counts.out >= Math.max(1, Math.ceil(had * 0.2))) {
    const last = lastSales(r.pharmacies.filter((p) => availability(p) === 'out'))
    return { kind: 'out', text: `Закончился в ${ph(counts.out)} из ${had}${last ? `, последние продажи там ${last}` : ''}`, counts }
  }
  if (counts.idle >= Math.max(1, Math.ceil(had * 0.3))) {
    return { kind: 'idle', text: `Есть в ${ph(counts.selling + counts.idle)}, но в ${counts.idle} не продаётся: дело в выкладке или в спросе`, counts }
  }
  return { kind: 'demand', text: `Есть почти везде (${counts.selling + counts.idle} из ${had}): упал спрос, а не наличие`, counts }
}

/** «6–10 декабря»: from the earliest to the median last sale, so one late straggler does not stretch it. */
function lastSales(list: HelperProductPharmacy[]): string {
  const days = list.map((p) => p.lastSale).filter((d): d is string => !!d).sort()
  if (days.length === 0) return ''
  const from = days[Math.floor(days.length * 0.1)]
  const to = days[Math.floor(days.length * 0.6)]
  return dateRange(from, to)
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

function dateRange(from: string, to: string): string {
  const [, m1, d1] = from.split('-').map(Number)
  const [, m2, d2] = to.split('-').map(Number)
  if (from === to) return `${d2} ${MONTHS[m2 - 1]}`
  return m1 === m2 ? `${d1}–${d2} ${MONTHS[m2 - 1]}` : `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]}`
}

/** «сегодня», «вчера», «5 дней назад», «12 ноября» for older ones; [today] is YYYY-MM-DD of the viewer. */
export function lastSaleText(day: string | null, today: string): string {
  if (!day) return 'не продавался'
  const days = Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000)
  if (days <= 0) return 'сегодня'
  if (days === 1) return 'вчера'
  if (days < 14) return `${days} ${plural(days, 'день', 'дня', 'дней')} назад`
  const [, m, d] = day.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}

/** Packs as people say them: «3 уп.», «0,5 уп.». */
export function packs(n: number): string {
  return `${n.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} уп.`
}
