// «Эффективность продаж» (Sasha, 14.12.2026): the same cells added up by pharmacist, pharmacy, city or division, with the
// growth of each to as many days right before. The server sends one cell per pharmacist and pharmacy; switching,
// narrowing and sorting happen here without another request.

import type {
  SalesCellDto,
  SalesFiguresDto,
  SalesNetworkDto,
  SalesNetworkFiguresDto,
  SalesReportDto,
  SubstitutionPharmacyDto,
} from '@/lib/api-types'
import { cycleSort, type ColumnSort } from '@/lib/tableSort'
import { NEXT_DIMENSION, type Dimension, type Place, type PlaceFilter } from './substitutionGroups'

export { NEXT_DIMENSION }
export type { Dimension, Place, PlaceFilter }

export const EMPTY_FIGURES: SalesFiguresDto = { receipts: 0, amount: 0, promoAmount: 0, tipSold: 0, tipAmount: 0 }

export const addFigures = (a: SalesFiguresDto, b: SalesFiguresDto): SalesFiguresDto => ({
  receipts: a.receipts + b.receipts,
  amount: a.amount + b.amount,
  promoAmount: a.promoAmount + b.promoAmount,
  tipSold: a.tipSold + b.tipSold,
  tipAmount: a.tipAmount + b.tipAmount,
})

/** Growth in %, one decimal; null when there was nothing before (growth from zero says nothing). */
export function growth(now: number, before: number): number | null {
  if (before <= 0) return null
  return Math.round(((now - before) * 1000) / before) / 10
}

/** «+12,5%», «−3%», «0%»: the growth as people read it. */
export const growthRu = (value: number): string =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`

/** The share of promo in all sales, %, one decimal; null without sales. */
export function promoShare(f: SalesFiguresDto): number | null {
  if (f.amount <= 0) return null
  return Math.round((f.promoAmount * 1000) / f.amount) / 10
}

export interface SalesRow {
  id: string
  /** Blank: the city, the division or the seller is unknown; the page names it. */
  name: string
  /** Under the name: the pharmacy of a pharmacist, the city of a pharmacy, the head of a division. */
  sub: string
  pharmacies: number
  now: SalesFiguresDto
  before: SalesFiguresDto
}

const UNKNOWN_PHARMACY: SubstitutionPharmacyDto = { id: '', name: '', city: '', division: null, director: '' }

const pharmacyMap = (data: SalesReportDto) => new Map(data.pharmacies.map((p) => [p.id, p]))

function placeId(place: Place, pharmacyId: string, pharmacy: SubstitutionPharmacyDto): string {
  if (place === 'pharmacy') return pharmacyId
  if (place === 'city') return pharmacy.city
  return pharmacy.division === null ? '' : String(pharmacy.division)
}

/** Every chosen place must match: Алматы inside division 6 is not the whole Алматы. */
function narrowed(data: SalesReportDto, places: PlaceFilter[]): SalesCellDto[] {
  if (places.length === 0) return data.cells
  const map = pharmacyMap(data)
  return data.cells.filter((c) =>
    places.every((f) => placeId(f.place, c.pharmacyId, map.get(c.pharmacyId) ?? UNKNOWN_PHARMACY) === f.id),
  )
}

const sumNow = (cells: SalesCellDto[]) => cells.reduce((s, c) => addFigures(s, c.now), EMPTY_FIGURES)
const sumBefore = (cells: SalesCellDto[]) => cells.reduce((s, c) => addFigures(s, c.before), EMPTY_FIGURES)

export interface SalesTotals {
  now: SalesFiguresDto
  before: SalesFiguresDto
  /** Pharmacists who sold anything in the chosen days. */
  sellers: number
  /** Sales of receipts whose seller is unknown: in the totals and the places, not among the pharmacists. */
  unknownAmount: number
}

export function salesTotals(data: SalesReportDto, places: PlaceFilter[]): SalesTotals {
  const cells = narrowed(data, places)
  const sellers = new Set(cells.filter((c) => c.sellerId && c.now.receipts > 0).map((c) => c.sellerId))
  return {
    now: sumNow(cells),
    before: sumBefore(cells),
    sellers: sellers.size,
    unknownAmount: sumNow(cells.filter((c) => !c.sellerId)).amount,
  }
}

/** A pharmacist stands with the pharmacy of the largest sales; the others are still counted in the figures. */
function mainPharmacy(cells: SalesCellDto[], map: Map<string, SubstitutionPharmacyDto>): string {
  const main = cells.reduce((best, c) => (c.now.amount > best.now.amount ? c : best))
  return map.get(main.pharmacyId)?.name ?? ''
}

export function groupSales(data: SalesReportDto, by: Dimension, places: PlaceFilter[]): SalesRow[] {
  const map = pharmacyMap(data)
  const sellerNames = new Map(data.sellers.map((s) => [s.id, s.name]))
  const groups = new Map<string, SalesCellDto[]>()
  for (const cell of narrowed(data, places)) {
    if (by === 'seller' && !cell.sellerId) continue
    const id =
      by === 'seller' ? cell.sellerId : placeId(by, cell.pharmacyId, map.get(cell.pharmacyId) ?? UNKNOWN_PHARMACY)
    groups.set(id, [...(groups.get(id) ?? []), cell])
  }
  return [...groups].map(([id, cells]) => {
    const first = map.get(cells[0].pharmacyId) ?? UNKNOWN_PHARMACY
    const names: Record<Dimension, [string, string]> = {
      seller: [sellerNames.get(id) ?? id, mainPharmacy(cells, map)],
      pharmacy: [first.name || id, first.city],
      city: [id, ''],
      division: [id, first.director],
    }
    const [name, sub] = names[by]
    return {
      id,
      name,
      sub,
      pharmacies: new Set(cells.map((c) => c.pharmacyId)).size,
      now: sumNow(cells),
      before: sumBefore(cells),
    }
  })
}

/** The name of the place the list is narrowed to; blank when it is the unknown city or division. */
export function placeName(data: SalesReportDto, filter: PlaceFilter): string {
  if (filter.place !== 'pharmacy') return filter.id
  return pharmacyMap(data).get(filter.id)?.name ?? filter.id
}

/** Sasha's three figures, each with its growth. */
export const SALES_METRICS = ['amount', 'promoAmount', 'tipAmount'] as const
export type SalesMetric = (typeof SALES_METRICS)[number]

export const SALES_COLUMNS = [
  'amount',
  'amountGrowth',
  'promoAmount',
  'promoGrowth',
  'promoShare',
  'tipAmount',
  'tipGrowth',
] as const
export type SalesColumn = (typeof SALES_COLUMNS)[number]
export type SalesSortKey = SalesColumn | 'name'
/** `null`: no column chosen, the list stands by sales, the largest first. */
export type SalesSort = ColumnSort<SalesSortKey> | null

/** The value a column sorts by; a growth or share that cannot be computed goes last either way. */
export function columnValue(row: SalesRow, column: SalesColumn): number | null {
  switch (column) {
    case 'amount':
      return row.now.amount
    case 'amountGrowth':
      return growth(row.now.amount, row.before.amount)
    case 'promoAmount':
      return row.now.promoAmount
    case 'promoGrowth':
      return growth(row.now.promoAmount, row.before.promoAmount)
    case 'promoShare':
      return promoShare(row.now)
    case 'tipAmount':
      return row.now.tipAmount
    case 'tipGrowth':
      return growth(row.now.tipAmount, row.before.tipAmount)
  }
}

export function sortSales<T extends SalesRow & { title: string }>(rows: T[], sort: SalesSort): T[] {
  const byName = (a: T, b: T) => a.title.localeCompare(b.title, 'ru', { numeric: true }) || a.id.localeCompare(b.id)
  const by = sort?.by ?? 'amount'
  const direction = sort?.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    if (by === 'name') return direction * byName(a, b)
    const x = columnValue(a, by)
    const y = columnValue(b, by)
    if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0) || b.now.amount - a.now.amount
    return direction * (x - y) || b.now.amount - a.now.amount || byName(a, b)
  })
}

/** Figures start from the largest, names from «А»; the third click on a column switches sorting off. */
export const nextSalesSort = (sort: SalesSort, by: SalesSortKey): SalesSort =>
  cycleSort(sort, by, by === 'name' ? 'asc' : 'desc')

// ── Honest growth (INK-527, owner 14.12.2026: «Алматы +65%… ну это же неправда») ────────────────────────────────────────
// ePharm lost whole days of receipts in November, so a growth on its own receipts showed +54% while Standard-N sold +5%.
// Sales, promo and receipts come from the whole network in Standard-N; a growth is shown only when both periods are
// loaded there. ePharm's own figures (tips, the list by pharmacist) carry a growth only when ePharm saw nearly every
// receipt of the network in both periods.

/** ePharm saw at least this share of the network's receipts in each period. */
export const RELIABLE_COVERAGE_PCT = 90
/** And the share moved by no more than this between the periods. */
export const RELIABLE_COVERAGE_GAP = 5

export function epharmGrowthReliable(data: SalesReportDto): boolean {
  const now = data.coverage?.nowPct ?? null
  const before = data.coverage?.beforePct ?? null
  if (now === null || before === null) return false
  return now >= RELIABLE_COVERAGE_PCT && before >= RELIABLE_COVERAGE_PCT && Math.abs(now - before) <= RELIABLE_COVERAGE_GAP
}

/** The same report with the days before emptied: every growth turns into «—» instead of a wrong number. */
export function withoutBefore(data: SalesReportDto): SalesReportDto {
  return { ...data, cells: data.cells.map((c) => ({ ...c, before: EMPTY_FIGURES })) }
}

export interface NetworkTotals {
  now: SalesNetworkFiguresDto
  before: SalesNetworkFiguresDto
}

const EMPTY_NET: SalesNetworkFiguresDto = { receipts: 0, amount: 0, promoAmount: 0 }
const addNet = (a: SalesNetworkFiguresDto, b: SalesNetworkFiguresDto): SalesNetworkFiguresDto => ({
  receipts: a.receipts + b.receipts,
  amount: a.amount + b.amount,
  promoAmount: a.promoAmount + b.promoAmount,
})

export function networkTotals(net: SalesNetworkDto): NetworkTotals {
  return net.cells.reduce(
    (s, c) => ({ now: addNet(s.now, c.now), before: addNet(s.before, c.before) }),
    { now: EMPTY_NET, before: EMPTY_NET },
  )
}

/** The network cells added up by city or division; blank id: the place is unknown. */
export function groupNetwork(net: SalesNetworkDto, place: 'city' | 'division'): (NetworkTotals & { id: string })[] {
  const map = new Map(net.pharmacies.map((p) => [p.id, p]))
  const groups = new Map<string, NetworkTotals>()
  for (const cell of net.cells) {
    const pharmacy = map.get(cell.pharmacyId) ?? UNKNOWN_PHARMACY
    const id = place === 'city' ? pharmacy.city : pharmacy.division === null ? '' : String(pharmacy.division)
    const sum = groups.get(id) ?? { now: EMPTY_NET, before: EMPTY_NET }
    groups.set(id, { now: addNet(sum.now, cell.now), before: addNet(sum.before, cell.before) })
  }
  return [...groups].map(([id, sum]) => ({ id, ...sum }))
}
