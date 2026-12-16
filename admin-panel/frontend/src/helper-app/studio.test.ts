import { describe, expect, it } from 'vitest'
import type { HelperPharmacy, HelperReport } from './api'
import { demoListening, demoReviews } from './demo'
import { telegramText } from './digest'
import { growth, growthColor, money, plural, signed } from './format'
import { groupsOf, initials, sectionOfTab } from './model'
import { layout } from './viz/layout'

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

  it('places every pharmacy of the constellation inside the picture', () => {
    const clusters = groupsOf(report('director')).map((g) => ({
      id: g.id, label: g.short, hint: g.title, growth: g.growth, amount: g.amount,
      members: g.pharmacies.map((p) => ({ id: String(p.profileId), label: p.number, hint: '', growth: null, amount: p.figures.amount })),
    }))
    const { inner, outer } = layout(clusters)
    expect(inner).toHaveLength(2)
    expect(outer).toHaveLength(3)
    outer.forEach((p) => {
      expect(p.x).toBeGreaterThan(0)
      expect(p.x).toBeLessThan(760)
      expect(p.y).toBeGreaterThan(0)
      expect(p.y).toBeLessThan(640)
    })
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

  it('write the Telegram digest from the real figures', () => {
    const text = telegramText(report('director'), { engine: 'rules', headline: 'Сеть просела', findings: [{ kind: 'drop', title: 'Аптека 2', text: '', action: 'Позвонить МАС', tab: 'pharmacies' }], dataTo: '', generatedAt: '', aiError: null })
    expect(text).toContain('Выручка 290 ₸ (−3,3%)')
    expect(text).toContain('1) Аптека 2: Позвонить МАС')
  })
})
