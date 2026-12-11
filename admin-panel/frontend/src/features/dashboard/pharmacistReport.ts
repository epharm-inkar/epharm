// The report by pharmacist: searching, sorting and adding up happen in the browser, the server sends every row.

import type { PharmacistReportRowDto } from '@/lib/api-types'
import { cycleSort, type ColumnSort } from '@/lib/tableSort'

/** Sasha's columns, in his order (03.12.2026). */
export const REPORT_COLUMNS = [
  'activeDays',
  'packs',
  'amount',
  'promoPacks',
  'promoAmount',
  'shown',
  'accepted',
  // 10.12.2026, Sasha: «сюда колонку сколько заработала бонусов».
  'bonus',
] as const
export type ReportColumn = (typeof REPORT_COLUMNS)[number]
export type ReportSortKey = ReportColumn | 'name'
/** `null`: no column chosen, the report stands by turnover, the largest first. */
export type ReportSort = ColumnSort<ReportSortKey> | null

const byName = (a: PharmacistReportRowDto, b: PharmacistReportRowDto) =>
  a.name.localeCompare(b.name, 'ru', { numeric: true }) || a.id.localeCompare(b.id)

/** Equal rows stand by turnover, then by name, so the order never jumps between refreshes. */
export function sortReport(rows: PharmacistReportRowDto[], sort: ReportSort): PharmacistReportRowDto[] {
  const by = sort?.by ?? 'amount'
  const direction = sort?.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    if (by === 'name') return direction * byName(a, b)
    return direction * (a[by] - b[by]) || b.amount - a.amount || byName(a, b)
  })
}

/** Only pharmacists with a receipt, a tip or a bonus in the chosen days: the rest would be a row of zeros. */
export const hasWork = (row: PharmacistReportRowDto) => row.receipts > 0 || row.shown > 0 || row.bonus !== 0

export function searchReport(rows: PharmacistReportRowDto[], search: string) {
  const needle = search.trim().toLowerCase()
  if (!needle) return rows
  return rows.filter((row) => `${row.name} ${row.pharmacyName} ${row.city}`.toLowerCase().includes(needle))
}

/** Figures start from the largest, names from «А»; the third click on a column switches sorting off. */
export const nextSort = (sort: ReportSort, by: ReportSortKey): ReportSort =>
  cycleSort(sort, by, by === 'name' ? 'asc' : 'desc')

export type ReportTotals = Record<ReportColumn, number> & { people: number }

/** The «Итого» row: sums of the rows in the list; active days are not added up, it is the number of people. */
export function reportTotals(rows: PharmacistReportRowDto[]): ReportTotals {
  const sum = (key: ReportColumn) => rows.reduce((s, row) => s + row[key], 0)
  return {
    people: rows.length,
    activeDays: 0,
    packs: sum('packs'),
    amount: sum('amount'),
    promoPacks: sum('promoPacks'),
    promoAmount: sum('promoAmount'),
    shown: sum('shown'),
    accepted: sum('accepted'),
    bonus: sum('bonus'),
  }
}

/** Pieces of a pack are sold too («0,5»): one decimal, and only when there is one. */
export const qtyRu = (value: number) => value.toLocaleString('ru-RU', { maximumFractionDigits: 1 })
