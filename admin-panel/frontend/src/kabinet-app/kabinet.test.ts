import { describe, expect, it } from 'vitest'
import type { Pharmacy } from './api'
import { addDays, change, glue, money, period, phone, plural, signed, when } from './format'
import { exampleOrders } from './example'
import { headOf, rowsOf, total } from './groups'
import { groupBy } from './levels'
import { parseView, viewKey, withView } from './nav'
import { nextSort, sortBy } from './sort'

const plain = (s: string) => s.replace(/\u00a0/g, ' ')

const pharmacy = (id: number, division: number | null, manager: string, amount: number, before: number, rating: number | null): Pharmacy => ({
  profileId: id, city: 'Астана', address: `Абая, ${id}`, division, director: division ? `Глава ${division}` : '', manager, category: '',
  figures: { amount, amountBefore: before, receipts: 0, receiptsBefore: 0, promoAmount: 0, promoAmountBefore: 0 },
  rating: rating === null ? null : { firmId: '1', rating, ratingsCount: 1, reviewsYear: 4, negativeYear: 2, reviewsMonth: 2, negativeMonth: 1 },
  coursePeople: 2, coursePassed: 1, openComplaints: id === 1 ? 1 : 0, openTasks: 1, lateTasks: 0, stopped: 0, lost: id * 10,
})

describe('numbers and dates as people say them', () => {
  it('money, change and plurals', () => {
    expect(plain(money(272_600_000))).toBe('272,6 млн ₸')
    expect(plain(money(38_200))).toBe('38 200 ₸')
    expect(plain(money(-1_500_000))).toBe('−1,5 млн ₸')
    expect(signed(change(80, 100))).toBe('−20%')
    expect(signed(change(100.04, 100))).toBe('0%')
    expect(signed(change(5, 0))).toBe('—')
    expect([1, 2, 5, 11, 21, 112].map((n) => plural(n, 'аптека', 'аптеки', 'аптек'))).toEqual(['аптека', 'аптеки', 'аптек', 'аптек', 'аптека', 'аптек'])
  })
  it('periods and moments in Almaty time', () => {
    expect(plain(period('2026-12-21', '2026-12-27'))).toBe('21–27 декабря')
    expect(plain(period('2026-11-30', '2026-12-06'))).toBe('30 ноября – 6 декабря')
    expect(when('2026-12-27T20:30:00Z', new Date('2026-12-28T05:00:00Z'))).toBe('сегодня в 01:30')
    expect(when('2026-12-27T10:00:00Z', new Date('2026-12-28T05:00:00Z'))).toBe('вчера в 15:00')
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(phone('77011234567')).toBe('+7 701 123-45-67')
  })
})

describe('the table of the network', () => {
  const list = [pharmacy(1, 4, 'Ким А.', 100, 200, 3), pharmacy(2, 4, 'Ким А.', 300, 200, 5), pharmacy(3, 9, 'Ли Б.', 50, 50, null), pharmacy(4, null, '', 10, 10, 4)]
  it('adds pharmacies up by division and manager; one without either stays only among pharmacies', () => {
    const divisions = rowsOf(list, 'division')
    expect(divisions.map((r) => [r.title, r.pharmacies, r.amount])).toEqual([['Глава 4', 2, 400], ['Глава 9', 1, 50]])
    expect(divisions[0]).toMatchObject({ rating: 4, negative: 2, reviews: 4, course: 50, complaints: 1, change: 0 })
    expect(divisions[1].rating).toBeNull()
    expect(rowsOf(list, 'manager').map((r) => viewKey(r.view))).toEqual(['manager:Ким А.', 'manager:Ли Б.'])
    expect(rowsOf(list, 'pharmacy')).toHaveLength(4)
    expect(total(list).amount).toBe(460)
  })
  it('sorts on the first click, reverses on the second, returns to its own order on the third', () => {
    const first = nextSort(null, 'amount')
    const second = nextSort(first, 'amount')
    expect([first, second, nextSort(second, 'amount')]).toEqual([{ key: 'amount', dir: 'desc' }, { key: 'amount', dir: 'asc' }, null])
    const rows = rowsOf(list, 'pharmacy')
    expect(sortBy(rows, first, (r) => r.amount).map((r) => r.id)).toEqual(['2', '1', '3', '4'])
    expect(sortBy(rows, null, (r) => r.amount)).toBe(rows)
    // A pharmacy without a rating stays last in both directions.
    expect(sortBy(rows, { key: 'rating', dir: 'asc' }, (r) => r.rating).at(-1)?.id).toBe('3')
    expect(sortBy(rows, { key: 'rating', dir: 'desc' }, (r) => r.rating).at(-1)?.id).toBe('3')
  })
})

describe('people and what they saved', () => {
  it('a division has one head on every page: the name most of its pharmacies carry', () => {
    const list = [{ director: 'Прежний' }, { director: 'Нынешний' }, { director: '' }, { director: 'Нынешний' }]
    expect(headOf(list)).toBe('Нынешний')
    const places = list.map((d, i) => ({ ...d, profileId: i, city: '', address: '', division: 3, manager: '' }))
    expect(groupBy(places, 'division')[0].title).toBe('Нынешний')
    expect(groupBy(places, 'manager')).toEqual([])
  })
  it('made-up orders stay inside the chosen days and the given pharmacies, the same on every visit', () => {
    const places = Array.from({ length: 40 }, (_, i) => ({ profileId: i + 1, city: 'Астана', address: 'Абая, 1', division: 4, director: '', manager: 'М' }))
    const now = Date.parse('2026-12-28T06:00:00Z')
    const week = exampleOrders(places, 7, now)
    expect(week.length).toBeGreaterThan(0)
    expect(week.every((o) => now - Date.parse(o.createdAt) < 7 * 86_400_000 && o.profileId <= 40 && o.id.startsWith('example-'))).toBe(true)
    expect(exampleOrders(places, 7, now)).toEqual(week)
  })
  it('initials stay with the surname', () => {
    expect(glue('Бермагамбетова А. У.')).toBe('Бермагамбетова\u00a0А.\u00a0У.')
  })
})

describe('whose eyes the page is seen with', () => {
  const own = { role: 'director', id: null } as const
  it('is read from the address and anything strange is one’s own view', () => {
    expect(parseView('manager:Ким А. Б.', own)).toEqual({ role: 'manager', id: 'Ким А. Б.' })
    for (const raw of [null, '', 'division:', 'root:1', 'division']) expect(parseView(raw, own)).toEqual(own)
  })
  it('goes along to the next page unless that page names another', () => {
    expect(withView('tasks/1', 'division:4')).toBe('/tasks/1?as=division%3A4')
    expect(withView('voice?tab=rating', 'division:4')).toBe('/voice?tab=rating&as=division%3A4')
    expect(withView('network?as=manager%3AX', 'division:4')).toBe('/network?as=manager%3AX')
    expect(withView('', null)).toBe('/')
  })
})
