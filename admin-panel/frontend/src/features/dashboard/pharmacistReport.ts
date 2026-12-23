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
export function sortReport<T extends PharmacistReportRowDto>(rows: T[], sort: ReportSort): T[] {
  const by = sort?.by ?? 'amount'
  const direction = sort?.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    if (by === 'name') return direction * byName(a, b)
    return direction * (a[by] - b[by]) || b.amount - a.amount || byName(a, b)
  })
}

/** Only pharmacists with a receipt, a tip or a bonus in the chosen days: the rest would be a row of zeros. */
export const hasWork = (row: PharmacistReportRowDto) => row.receipts > 0 || row.shown > 0 || row.bonus !== 0

export function searchReport<T extends PharmacistReportRowDto>(rows: T[], search: string): T[] {
  const needle = search.trim().toLowerCase()
  if (!needle) return rows
  return rows.filter((row) => `${row.name} ${row.pharmacyName} ${row.city}`.toLowerCase().includes(needle))
}

/** Figures start from the largest, names from «А»; the third click on a column switches sorting off. */
export const nextSort = (sort: ReportSort, by: ReportSortKey): ReportSort =>
  cycleSort(sort, by, by === 'name' ? 'asc' : 'desc')

/** 23.12.2026, the owner: the same figures by pharmacy, by network manager (МАС) and by division head. */
export const REPORT_GROUPS = ['seller', 'pharmacy', 'division', 'manager'] as const
export type ReportGroup = (typeof REPORT_GROUPS)[number]
export type ReportPlace = Exclude<ReportGroup, 'seller'>
export interface ReportFilter {
  place: ReportPlace
  id: string
}
/** A division opens into its managers, a manager into the pharmacies, a pharmacy into its pharmacists. */
export const NEXT_GROUP: Record<ReportPlace, ReportGroup> = { division: 'manager', manager: 'pharmacy', pharmacy: 'seller' }

/** A row of the table: one pharmacist, or a place with everybody in it. */
export type ReportRow = PharmacistReportRowDto & { people?: number }

const placeOfRow = (row: PharmacistReportRowDto, place: ReportPlace): string => {
  if (place === 'pharmacy') return row.pharmacyName
  if (place === 'manager') return row.manager ?? ''
  return row.division == null ? '' : String(row.division)
}

export const narrowReport = (rows: PharmacistReportRowDto[], filters: ReportFilter[]) =>
  rows.filter((row) => filters.every((filter) => placeOfRow(row, filter.place) === filter.id))

/** Rows added up by place; `titleOf` names the place, the unknown one too. */
export function groupReport(rows: PharmacistReportRowDto[], place: ReportPlace, titleOf: (id: string) => string): ReportRow[] {
  const groups = new Map<string, PharmacistReportRowDto[]>()
  for (const row of rows) {
    const id = placeOfRow(row, place)
    const group = groups.get(id)
    if (group) group.push(row)
    else groups.set(id, [row])
  }
  return [...groups].map(([id, some]) => ({
    ...some[0],
    ...reportTotals(some),
    id,
    name: titleOf(id),
    // Under the name: the city of a pharmacy, the head of a division or of a manager.
    pharmacyName: place === 'pharmacy' ? some[0].city : (some[0].director ?? ''),
    city: '',
    receipts: some.reduce((sum, row) => sum + row.receipts, 0),
  }))
}

export type ReportTotals = Record<ReportColumn, number> & { people: number }

/** The «Итого» row: sums of the rows in the list; active days are not added up, it is the number of people. */
export function reportTotals(rows: ReportRow[]): ReportTotals {
  const sum = (key: ReportColumn) => rows.reduce((s, row) => s + row[key], 0)
  return {
    people: rows.reduce((s, row) => s + (row.people ?? 1), 0),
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
