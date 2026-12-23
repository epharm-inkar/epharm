// «Замены по подсказкам» (owner, 03.12.2026): the same tips by pharmacist, pharmacy, city, division or manager (МАС). The server sends
// one cell per pharmacist and pharmacy; everything else is added up here, so switching and opening need no request.

import type { SubstitutionCellDto, SubstitutionPharmacyDto, SubstitutionSellersDto } from '@/lib/api-types'

export const DIMENSIONS = ['seller', 'pharmacy', 'city', 'division', 'manager'] as const
export type Dimension = (typeof DIMENSIONS)[number]
export type Place = Exclude<Dimension, 'seller'>

/** The place a list is narrowed to: «Дивизион 4», «Астана», one pharmacy. */
export interface PlaceFilter {
  place: Place
  id: string
}

export interface GroupRow {
  id: string
  /** Blank: the city, the division or the manager is unknown, the page names it. */
  name: string
  /** What stands under the name: the pharmacy of a pharmacist, the city of a pharmacy, the head of a division or of a manager. */
  sub: string
  shown: number
  done: number
  amount: number
  /** Known pharmacists who were offered a substitution, and those of them who made at least one. */
  sellers: number
  sellersDone: number
  pharmacies: number
}

export interface GroupTotals {
  shown: number
  done: number
  amount: number
  sellers: number
  sellersDone: number
  unknownShown: number
  unknownDone: number
}

/** Opening a row leads to the next level: a division to its managers (МАС), a manager or a city to the pharmacies, a pharmacy to its pharmacists. */
export const NEXT_DIMENSION: Record<Place, Dimension> = {
  division: 'manager',
  manager: 'pharmacy',
  city: 'pharmacy',
  pharmacy: 'seller',
}

const UNKNOWN_PHARMACY: SubstitutionPharmacyDto = { id: '', name: '', city: '', division: null, director: '' }

const pharmacyMap = (data: SubstitutionSellersDto) => new Map(data.pharmacies.map((p) => [p.id, p]))

export function placeId(place: Place, pharmacyId: string, pharmacy: SubstitutionPharmacyDto): string {
  if (place === 'pharmacy') return pharmacyId
  if (place === 'city') return pharmacy.city
  if (place === 'manager') return pharmacy.manager ?? ''
  return pharmacy.division === null ? '' : String(pharmacy.division)
}

/** Every chosen place must match: Алматы inside division 6 is not the whole Алматы. */
function narrowed(data: SubstitutionSellersDto, places: PlaceFilter[]): SubstitutionCellDto[] {
  if (places.length === 0) return data.cells
  const map = pharmacyMap(data)
  return data.cells.filter((c) =>
    places.every((f) => placeId(f.place, c.pharmacyId, map.get(c.pharmacyId) ?? UNKNOWN_PHARMACY) === f.id),
  )
}

/** The pharmacists of the cells, each with the number of substitutions made there. */
function doneBySeller(cells: SubstitutionCellDto[]): Map<string, number> {
  const result = new Map<string, number>()
  for (const c of cells) {
    if (c.sellerId) result.set(c.sellerId, (result.get(c.sellerId) ?? 0) + c.done)
  }
  return result
}

const sum = (cells: SubstitutionCellDto[], key: 'shown' | 'done' | 'amount') => cells.reduce((s, c) => s + c[key], 0)
const withDone = (sellers: Map<string, number>) => [...sellers.values()].filter((n) => n > 0).length

export function totals(data: SubstitutionSellersDto, places: PlaceFilter[]): GroupTotals {
  const cells = narrowed(data, places)
  const unknown = cells.filter((c) => !c.sellerId)
  const sellers = doneBySeller(cells)
  return {
    shown: sum(cells, 'shown'),
    done: sum(cells, 'done'),
    amount: sum(cells, 'amount'),
    sellers: sellers.size,
    sellersDone: withDone(sellers),
    unknownShown: sum(unknown, 'shown'),
    unknownDone: sum(unknown, 'done'),
  }
}

/** A pharmacist stands with the pharmacy of most offers; the others are still counted in the numbers. */
function mainPharmacy(cells: SubstitutionCellDto[], map: Map<string, SubstitutionPharmacyDto>): string {
  const main = cells.reduce((best, c) => (c.shown > best.shown ? c : best))
  return map.get(main.pharmacyId)?.name ?? ''
}

export function groupRows(data: SubstitutionSellersDto, by: Dimension, places: PlaceFilter[]): GroupRow[] {
  const map = pharmacyMap(data)
  const sellerNames = new Map(data.sellers.map((s) => [s.id, s.name]))
  const groups = new Map<string, SubstitutionCellDto[]>()
  for (const cell of narrowed(data, places)) {
    if (by === 'seller' && !cell.sellerId) continue
    const id =
      by === 'seller' ? cell.sellerId : placeId(by, cell.pharmacyId, map.get(cell.pharmacyId) ?? UNKNOWN_PHARMACY)
    groups.set(id, [...(groups.get(id) ?? []), cell])
  }
  return [...groups].map(([id, cells]) => {
    const first = map.get(cells[0].pharmacyId) ?? UNKNOWN_PHARMACY
    const sellers = doneBySeller(cells)
    const names: Record<Dimension, [string, string]> = {
      seller: [sellerNames.get(id) ?? id, by === 'seller' ? mainPharmacy(cells, map) : ''],
      pharmacy: [first.name || id, first.city],
      city: [id, ''],
      division: [id, first.director],
      manager: [id, first.director],
    }
    const [name, sub] = names[by]
    return {
      id,
      name,
      sub,
      shown: sum(cells, 'shown'),
      done: sum(cells, 'done'),
      amount: sum(cells, 'amount'),
      sellers: sellers.size,
      sellersDone: withDone(sellers),
      pharmacies: new Set(cells.map((c) => c.pharmacyId)).size,
    }
  })
}

/** The name of the place the list is narrowed to; blank when it is the unknown city or division. */
export function filterName(data: SubstitutionSellersDto, filter: PlaceFilter): string {
  if (filter.place !== 'pharmacy') return filter.id
  return pharmacyMap(data).get(filter.id)?.name ?? filter.id
}
