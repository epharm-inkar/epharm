import { describe, expect, it } from 'vitest'
import { f, none, salesData } from './salesReport.fixture'
import { groupSales, growth, nextSalesSort, promoShare, salesTotals, sortSales } from './salesReport'

describe('sales report', () => {
  it('computes growth and the promo share, and none from zero', () => {
    expect(growth(1200, 1000)).toBe(20)
    expect(growth(900, 1000)).toBe(-10)
    expect(growth(100, 0)).toBeNull()
    expect(promoShare(f(1000, 125))).toBe(12.5)
    expect(promoShare(none)).toBeNull()
  })

  it('adds the cells up by pharmacist, pharmacy, city and division, the same totals everywhere', () => {
    const amounts = (by: Parameters<typeof groupSales>[1]) =>
      Object.fromEntries(groupSales(salesData(), by, []).map((r) => [r.id, [r.now.amount, r.before.amount]]))
    expect(amounts('seller')).toEqual({ a: [1500, 1300], b: [400, 500], c: [100, 0] })
    expect(amounts('city')).toEqual({ Алматы: [1700, 1500], Кокшетау: [500, 500], '': [100, 0] })
    expect(amounts('division')).toEqual({ '6': [1800, 1500], '10': [400, 500], '': [100, 0] })
    const sum = (by: Parameters<typeof groupSales>[1]) =>
      groupSales(salesData(), by, []).reduce((s, r) => s + r.now.amount, 0)
    expect([sum('pharmacy'), sum('city'), sum('division')]).toEqual([2300, 2300, 2300])
    expect(salesTotals(salesData(), [])).toMatchObject({ sellers: 3, unknownAmount: 300 })
    expect(salesTotals(salesData(), []).now.amount).toBe(2300)
  })

  it('keeps a city inside the chosen division and names a pharmacist by the pharmacy of most sales', () => {
    const places = [{ place: 'division' as const, id: '6' }, { place: 'city' as const, id: 'Алматы' }]
    expect(groupSales(salesData(), 'pharmacy', places).map((r) => r.id)).toEqual(['Абая'])
    expect(groupSales(salesData(), 'seller', []).find((r) => r.id === 'a')?.sub).toBe('Аптека Абая')
  })

  it('sorts by a column, growth without a base last, and the third click switches sorting off', () => {
    const rows = groupSales(salesData(), 'seller', []).map((r) => ({ ...r, title: r.name }))
    expect(sortSales(rows, null).map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(sortSales(rows, { by: 'amountGrowth', dir: 'desc' }).map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(sortSales(rows, { by: 'amountGrowth', dir: 'asc' }).map((r) => r.id)).toEqual(['b', 'a', 'c'])
    expect(sortSales(rows, { by: 'name', dir: 'asc' }).map((r) => r.id)).toEqual(['a', 'b', 'c'])
    const first = nextSalesSort(null, 'promoAmount')
    expect(first).toEqual({ by: 'promoAmount', dir: 'desc' })
    expect(nextSalesSort(nextSalesSort(first, 'promoAmount'), 'promoAmount')).toBeNull()
  })
})
