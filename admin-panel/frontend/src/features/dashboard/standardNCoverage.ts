// Real coverage measured against the central Standard-N database (owner 09.12.2026): the base is what sold that day,
// not every pharmacy card (537 with closed ones and warehouses) or every pharmacist card (1 039 with fired people).

import type { StandardNCoverageDayDto } from '@/lib/api-types'

/** Finished days only: today's row is recomputed hourly and its pharmacies are still opening. */
export function completeDays(rows: StandardNCoverageDayDto[] | undefined): StandardNCoverageDayDto[] {
  return (rows ?? []).filter((row) => row.complete)
}

/** A share in percent with one decimal; 0 when there is no base. */
export const sharePct = (part: number, whole: number) =>
  whole > 0 ? Math.round((part * 1000) / whole) / 10 : 0
