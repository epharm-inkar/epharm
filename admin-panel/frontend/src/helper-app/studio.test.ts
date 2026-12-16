import { describe, expect, it } from 'vitest'
import type { HelperPharmacy, HelperReport } from './api'
import { demoListening, demoReviews } from './demo'
import { growth, growthColor, money, plural, signed } from './format'
import { cityPoint, frame, normalizeCity } from './geo'
import { citiesOf, groupsOf, initials, sectionOfTab } from './model'
import { periodText } from './period'

const ph = (id: number, division: number, manager: string, now: number, before: number): HelperPharmacy => ({
  profileId: id,
  number: String(id),
  name: `Аптека ${id}`,
  city: id % 2 ? 'Павлодар' : 'Астана',
  address: '',
  division,
  director: `Директор ${division}`,
  manager,
  category: '',
  figures: { amount: now, receipts: 10, promoAmount: 1, amountBefore: before, receiptsBefore: 10, promoAmountBefore: 1 },
  missing: 0,
  stopped: 0,
  openSignals: 0,
})

const pharmacies = [ph(1, 1, 'Эрлих А. В.', 120, 100), ph(2, 1, 'Эрлих А. В.', 70, 100), ph(3, 2, 'Ким С. Б.', 100, 100)]
const report = (role: HelperReport['scope']['role']): HelperReport => ({
  scope: { role, id: null, title: 'Вся сеть', subtitle: '', pharmacies: 3 },
  days: 7,
  from: '2026-12-08',
  to: '2026-12-14',
  previousFrom: '2026-12-01',
  previousTo: '2026-12-07',
  complete: true,
  totals: pharmacies.reduce((t, p) => ({ ...t, amount: t.amount + p.figures.amount, amountBefore: t.amountBefore + p.figures.amountBefore }), { amount: 0, receipts: 30, promoAmount: 3, amountBefore: 0, receiptsBefore: 30, promoAmountBefore: 3 }),
  daily: [],
  pharmacies,
  risers: [],
  fallers: [],
  promoProducts: [],
  gaps: { from: null, to: null, coreShare: 0.7, coreProducts: 0, missing: [], stopped: [] },
  signals: [],
})

describe('studio numbers', () => {
  it('reads money and growth as people say them', () => {
    expect(growth(1125, 1000)).toBe(12.5)
    expect(growth(10, 0)).toBeNull()
    expect(signed(-3)).toBe('−3%')
    expect(money(3_827_530_135)).toBe('3,8 млрд ₸')
    expect(plural(12, 'аптека', 'аптеки', 'аптек')).toBe('аптек')
  })

  it('paints falls red, growth green and no data grey', () => {
    expect(growthColor(-40)).toBe('rgb(255 92 112)')
    expect(growthColor(40)).toBe('rgb(52 224 161)')
    expect(growthColor(0)).toBe('rgb(255 196 87)')
    expect(growthColor(null)).toBe('rgb(148 163 184)')
  })
})

describe('studio model', () => {
  it('groups the director view by division and a division by manager', () => {
    const byDivision = groupsOf(report('director'))
    expect(byDivision.map((g) => [g.id, g.role, g.pharmacies.length])).toEqual([['1', 'division', 2], ['2', 'division', 1]])
    expect(byDivision[0].growth).toBe(-5)
    expect(byDivision[0].pharmacies[0].profileId).toBe(2)
    const byManager = groupsOf(report('division'))
    expect(byManager.map((g) => g.short)).toEqual(['ЭА', 'КС'])
    expect(initials('Ким С. Б.')).toBe('КС')
    expect(sectionOfTab('signals')).toBe('voice')
    expect(sectionOfTab('gaps')).toBe('products')
  })

  it('puts cities on the map and keeps unknown towns apart', () => {
    expect(normalizeCity('г. Нур-Султан')).toBe('нур-султан')
    expect(cityPoint('г. Нур-Султан')).toEqual(cityPoint('Астана'))
    expect(cityPoint('Өскемен')).toEqual(cityPoint('Усть-Каменогорск'))
    expect(cityPoint('Атлантида')).toBeNull()
    const { mapped, unmapped } = citiesOf([...pharmacies, { ...pharmacies[0], profileId: 9, city: 'Атлантида' }])
    expect(mapped.map((c) => [c.name, c.pharmacies])).toEqual([['Павлодар', 2], ['Астана', 1]])
    expect(mapped[0].growth).toBe(10)
    expect(unmapped.map((c) => c.name)).toEqual(['Атлантида'])
  })

  it('shows the whole country for the network and zooms in on one region', () => {
    const whole = frame([])
    const one = frame([{ name: 'Павлодар', ...cityPoint('Павлодар')!, amount: 1, growth: 0, pharmacies: 1 }])
    expect(one.w).toBeLessThan(whole.w / 2)
    expect(one.w / one.h).toBeCloseTo(whole.w / whole.h, 3)
  })

  it('names both periods in words', () => {
    const p = periodText({ days: 7, from: '2026-12-08', to: '2026-12-14', previousFrom: '2026-12-01', previousTo: '2026-12-07' })
    expect(p.sentence).toBe('Неделя 8–14 декабря по сравнению с неделей 1–7 декабря')
    expect(periodText({ days: 28, from: '2026-11-17', to: '2026-12-14', previousFrom: '2026-10-20', previousTo: '2026-11-16' }).now).toBe('17 ноября – 14 декабря')
  })
})

describe('studio demo examples', () => {
  it('are the same for the same view and lean complaints to falling pharmacies', () => {
    const a = demoReviews(pharmacies, 'director|')
    expect(a).toEqual(demoReviews(pharmacies, 'director|'))
    expect(a.length).toBeGreaterThanOrEqual(6)
    a.filter((r) => r.rating <= 2).forEach((r) => expect(r.pharmacy).toBe('2'))
    a.filter((r) => r.status === 'resolved').forEach((r) => expect(r.resolution).not.toBe(''))
    expect(demoReviews([], 'x')).toEqual([])
  })

  it('listen to at most twelve pharmacies with scores in range', () => {
    const l = demoListening(pharmacies, 'director|')
    expect(l.sessions).toHaveLength(3)
    l.sessions.forEach((s) => {
      expect(s.promo).toBeGreaterThanOrEqual(0)
      expect(s.polite).toBeLessThanOrEqual(100)
    })
    expect(demoListening([], 'x').scores).toEqual({ promo: 0, upsell: 0, polite: 0 })
  })

})

describe('studio table', () => {
  it('sorts down, then up, then back to its own order', async () => {
    const { nextSort, sortRows } = await import('./sort')
    const rows = [{ n: 'b', v: 2 }, { n: 'a', v: 3 }, { n: 'c', v: 1 }]
    let s = nextSort<'v' | 'n'>(null, 'v')
    expect(sortRows(rows, s).map((r) => r.v)).toEqual([3, 2, 1])
    s = nextSort(s, 'v')
    expect(sortRows(rows, s).map((r) => r.v)).toEqual([1, 2, 3])
    s = nextSort(s, 'v')
    expect(s).toBeNull()
    expect(sortRows(rows, s)).toBe(rows)
  })

  it('gives every row steady demo service figures in range', async () => {
    const { serviceOf } = await import('./demo')
    expect(serviceOf('division3', 9)).toEqual(serviceOf('division3', 9))
    const x = serviceOf('p1', -20)
    expect(x.rating).toBeGreaterThanOrEqual(3.4)
    expect(x.rating).toBeLessThanOrEqual(4.9)
    expect(x.complaints).toBeGreaterThanOrEqual(0)
    expect(x.polite).toBeLessThanOrEqual(98)
  })
})
