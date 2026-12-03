import type { SubstitutionSellerDto } from '@/lib/api-types'

/** A share of one or two offers says nothing: 1 of 1 would always come first. */
export const MIN_SHOWN_FOR_SHARE = 10

export const SELLER_SORTS = ['done', 'share', 'unused'] as const
export type SellerSort = (typeof SELLER_SORTS)[number]

export const share = (row: { done: number; shown: number }) => (row.shown > 0 ? row.done / row.shown : 0)

const byName = (a: SubstitutionSellerDto, b: SubstitutionSellerDto) => a.name.localeCompare(b.name, 'ru')

/** `done`: most substitutions first; `share`: best share among those offered enough; `unused`: offered a lot, used none. */
export function sortSellers(rows: SubstitutionSellerDto[], sort: SellerSort): SubstitutionSellerDto[] {
  if (sort === 'share') {
    return rows
      .filter((row) => row.shown >= MIN_SHOWN_FOR_SHARE)
      .sort((a, b) => share(b) - share(a) || b.done - a.done || b.shown - a.shown || byName(a, b))
  }
  if (sort === 'unused') {
    return rows.filter((row) => row.done === 0).sort((a, b) => b.shown - a.shown || byName(a, b))
  }
  return [...rows].sort((a, b) => b.done - a.done || share(b) - share(a) || b.shown - a.shown || byName(a, b))
}
