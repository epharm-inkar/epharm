// Made-up profit over the real sales: the margin and the costs are invented until accounting is connected.

import type { Pharmacy } from '../api'
import { chance } from './base'

export interface Earned extends Pharmacy {
  sales: number
  margin: number
  rent: number
  wages: number
  other: number
  profit: number
  profitBefore: number
}
const WEEKS = 4.3

export function earnedIn(list: Pharmacy[]): Earned[] {
  return list.filter((p) => p.manager && p.figures.amount > 0).map((p) => {
    const s = p.profileId * 19
    const sales = Math.round(p.figures.amount * WEEKS)
    const margin = Math.round(sales * (0.21 + chance(s) * 0.06))
    // A shop with small sales pays the same rent: that is what puts it in the red.
    const rent = Math.round(260_000 + chance(s + 1) * 220_000 + sales * 0.018)
    const wages = Math.round(420_000 + chance(s + 2) * 260_000 + sales * 0.05)
    const other = Math.round(sales * (0.018 + chance(s + 3) * 0.012))
    const profit = margin - rent - wages - other
    return { ...p, sales, margin, rent, wages, other, profit, profitBefore: Math.round(profit - sales * (chance(s + 4) - 0.42) * 0.04) }
  })
}

export const sumOf = (list: Earned[], key: 'sales' | 'margin' | 'rent' | 'wages' | 'other' | 'profit' | 'profitBefore') => list.reduce((a, p) => a + p[key], 0)

/** Six months, the last one is the sum above. */
export const profitByMonth = (list: Earned[]) => {
  const now = sumOf(list, 'profit')
  const before = sumOf(list, 'profitBefore')
  const seed = list.length * 3 + 1
  return [0.82, 0.88, 0.95, 0.9].map((k, i) => Math.round(before * (k + chance(seed + i) * 0.08))).concat([before, now])
}
