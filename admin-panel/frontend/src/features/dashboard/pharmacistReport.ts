// The report by pharmacist: filtering, sorting and adding up happen in the browser, the server sends every row.

import type { PharmacistReportRowDto } from '@/lib/api-types'

export const REPORT_COLUMNS = [
  'activeDays',
  'packs',
  'amount',
  'promoPacks',
  'promoAmount',
  'shown',
  'accepted',
] as const
export type ReportColumn = (typeof REPORT_COLUMNS)[number]
export type ReportSort = { by: ReportColumn | 'name'; desc: boolean }

export const REPORT_FILTERS = ['all', 'shown', 'accepted'] as const
export type ReportFilter = (typeof REPORT_FILTERS)[number]

export const DEFAULT_SORT: ReportSort = { by: 'accepted', desc: true }

const byName = (a: PharmacistReportRowDto, b: PharmacistReportRowDto) =>
  a.name.localeCompare(b.name, 'ru', { numeric: true }) || a.id.localeCompare(b.id)

/** Equal rows stand by tips, then by turnover, then by name, so the order never jumps between refreshes. */
export function sortReport(rows: PharmacistReportRowDto[], sort: ReportSort): PharmacistReportRowDto[] {
  const direction = sort.desc ? -1 : 1
  return [...rows].sort((a, b) => {
    if (sort.by === 'name') return direction * byName(a, b)
    return (
      direction * (a[sort.by] - b[sort.by]) || b.shown - a.shown || b.amount - a.amount || byName(a, b)
    )
  })
}

export function filterReport(rows: PharmacistReportRowDto[], filter: ReportFilter, search: string) {
  const needle = search.trim().toLowerCase()
  return rows.filter(
    (row) =>
      (filter === 'all' || row[filter] > 0) &&
      (!needle || `${row.name} ${row.pharmacyName} ${row.city}`.toLowerCase().includes(needle)),
  )
}

/** A click on the sorted column turns it around; another column starts with its largest figures, names from «А». */
export function nextSort(sort: ReportSort, by: ReportSort['by']): ReportSort {
  return sort.by === by ? { by, desc: !sort.desc } : { by, desc: by !== 'name' }
}

export function reportTotals(rows: PharmacistReportRowDto[]) {
  const sum = (key: ReportColumn) => rows.reduce((s, row) => s + row[key], 0)
  return {
    people: rows.filter((row) => row.receipts > 0 || row.shown > 0).length,
    promoPeople: rows.filter((row) => row.promoPacks > 0).length,
    packs: sum('packs'),
    amount: sum('amount'),
    promoPacks: sum('promoPacks'),
    promoAmount: sum('promoAmount'),
    shown: sum('shown'),
    accepted: sum('accepted'),
  }
}

/** Pieces of a pack are sold too («0,5»): one decimal, and only when there is one. */
export const qtyRu = (value: number) => value.toLocaleString('ru-RU', { maximumFractionDigits: 1 })
