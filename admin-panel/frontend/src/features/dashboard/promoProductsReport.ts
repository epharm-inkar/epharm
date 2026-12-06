// «Отчёт по промо-товарам» (Sasha, 05.12.2026): sorting, searching, adding up and the «хорошо / плохо» lists happen in
// the browser, the server sends every active promo.

import type { PromoOfferStatDto, PromoProductRowDto } from '@/lib/api-types'
import { cycleSort, type ColumnSort } from '@/lib/tableSort'

/** The figures of a row, in the order of the table. */
export const PROMO_COLUMNS = ['packs', 'amount', 'receipts', 'pharmacies', 'trend', 'shown', 'done'] as const
export type PromoColumn = (typeof PROMO_COLUMNS)[number]
export type PromoSortKey = PromoColumn | 'title'
/** `null`: no column chosen, the report stands by the sum of sales, the largest first. */
export type PromoSort = ColumnSort<PromoSortKey> | null

/** How many products each of the «хорошо / плохо» lists names. */
export const LEADERS = 10

/**
 * Packs now against the same days before. `null`: nothing to compare (no sales in both, or the days before are still
 * being computed); `new`: sold now, nothing before.
 */
export type Trend = { kind: 'none' } | { kind: 'new' } | { kind: 'pct'; pct: number }

export function trendOf(row: PromoProductRowDto, comparable: boolean): Trend {
  if (!comparable || (row.packs === 0 && row.prevPacks === 0)) return { kind: 'none' }
  if (row.prevPacks === 0) return { kind: 'new' }
  return { kind: 'pct', pct: Math.round(((row.packs - row.prevPacks) / row.prevPacks) * 100) }
}

/** The difference in packs sorts the trend: a big product that grew by half beats a small one that went 1 → 3. */
const trendValue = (row: PromoProductRowDto) => row.packs - row.prevPacks

const value = (row: PromoProductRowDto, column: PromoColumn) =>
  column === 'trend' ? trendValue(row) : row[column]

const byTitle = (a: PromoProductRowDto, b: PromoProductRowDto) =>
  a.title.localeCompare(b.title, 'ru', { numeric: true }) || a.id.localeCompare(b.id)

/** Equal rows stand by the sum of sales, then by name, so the order never jumps between refreshes. */
export function sortPromo(rows: PromoProductRowDto[], sort: PromoSort): PromoProductRowDto[] {
  const by = sort?.by ?? 'amount'
  const direction = sort?.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    if (by === 'title') return direction * byTitle(a, b)
    return direction * (value(a, by) - value(b, by)) || b.amount - a.amount || byTitle(a, b)
  })
}

/** Figures start from the largest, names from «А»; the third click on a column switches sorting off. */
export const nextPromoSort = (sort: PromoSort, by: PromoSortKey): PromoSort =>
  cycleSort(sort, by, by === 'title' ? 'asc' : 'desc')

export function searchPromo(rows: PromoProductRowDto[], search: string) {
  const needle = search.trim().toLowerCase()
  if (!needle) return rows
  return rows.filter((row) => `${row.title} ${row.productName} ${row.brand}`.toLowerCase().includes(needle))
}

export interface PromoTotals {
  products: number
  /** Products without a single sale in the period. */
  unsold: number
  packs: number
  amount: number
  receipts: number
  prevPacks: number
  shown: number
  done: number
}

/** The «Итого» row. Pharmacies are not added up: one pharmacy sells many products. */
export function promoTotals(rows: PromoProductRowDto[]): PromoTotals {
  const sum = (pick: (row: PromoProductRowDto) => number) => rows.reduce((s, row) => s + pick(row), 0)
  return {
    products: rows.length,
    unsold: rows.filter((row) => row.packs <= 0).length,
    packs: sum((row) => row.packs),
    amount: sum((row) => row.amount),
    receipts: sum((row) => row.receipts),
    prevPacks: sum((row) => row.prevPacks),
    shown: sum((row) => row.shown),
    done: sum((row) => row.done),
  }
}

/** «Продаются лучше всего»: the largest sums of the period. */
export const bestSellers = (rows: PromoProductRowDto[], n = LEADERS) =>
  sortPromo(rows.filter((row) => row.amount > 0), null).slice(0, n)

/** «Продаются хуже всего»: nothing sold first, then the smallest sums; equal ones fell most against the days before. */
export const worstSellers = (rows: PromoProductRowDto[], n = LEADERS) =>
  [...rows]
    .sort((a, b) => a.amount - b.amount || a.packs - b.packs || trendValue(a) - trendValue(b) || byTitle(a, b))
    .slice(0, n)

export interface OfferLeader {
  promo: PromoProductRowDto
  offer: PromoOfferStatDto
}

/** «Замены и допродажи, которые работают»: tips that ended in a sale most often, then the most shown. */
export function bestOffers(rows: PromoProductRowDto[], n = LEADERS): OfferLeader[] {
  return rows
    .flatMap((promo) => promo.offers.filter((offer) => offer.done > 0).map((offer) => ({ promo, offer })))
    .sort(
      (a, b) =>
        b.offer.done - a.offer.done ||
        b.offer.shown - a.offer.shown ||
        a.promo.title.localeCompare(b.promo.title, 'ru') ||
        a.offer.ruleId.localeCompare(b.offer.ruleId),
    )
    .slice(0, n)
}

/** Share of shown tips that ended in a sale, in whole percent; `null` when nothing was shown. */
export const conversion = (shown: number, done: number) => (shown > 0 ? Math.round((done / shown) * 100) : null)
