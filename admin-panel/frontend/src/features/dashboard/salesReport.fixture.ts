// The cells of «Продажи» for the tests: Анна sells in two pharmacies of division 6, «Абая» has receipts without a
// seller, «Склад» has no city or division.

import type { SalesFiguresDto, SalesReportDto } from '@/lib/api-types'

export const f = (amount: number, promoAmount = 0, tipAmount = 0, receipts = 1): SalesFiguresDto => ({
  receipts,
  amount,
  promoAmount,
  tipSold: tipAmount > 0 ? 1 : 0,
  tipAmount,
})
export const none = f(0, 0, 0, 0)

/** Анна sells in two pharmacies of division 6; «Абая» has receipts without a seller; «Склад» has no city or division. */
export const salesData = (): SalesReportDto => ({
  from: '2026-12-08',
  to: '2026-12-14',
  previousFrom: '2026-12-01',
  previousTo: '2026-12-07',
  missingDays: 0,
  previousMissingDays: 0,
  cells: [
    { sellerId: 'a', pharmacyId: 'Абая', now: f(1000, 200, 50), before: f(800, 100, 0) },
    { sellerId: 'a', pharmacyId: 'Кокшетау', now: f(500, 0), before: f(500, 0) },
    { sellerId: '', pharmacyId: 'Абая', now: f(300, 100), before: f(200, 100) },
    { sellerId: 'b', pharmacyId: 'Степная', now: f(400, 40, 20), before: f(500, 80, 10) },
    { sellerId: 'c', pharmacyId: 'Склад', now: f(100), before: none },
  ],
  daily: [],
  sellers: [
    { id: 'a', name: 'Анна' },
    { id: 'b', name: 'Болат' },
    { id: 'c', name: 'Вера' },
  ],
  pharmacies: [
    { id: 'Абая', name: 'Аптека Абая', city: 'Алматы', division: 6, director: 'Директор Шесть', manager: 'Первая А. А.' },
    { id: 'Кокшетау', name: 'Аптека Кокшетау', city: 'Кокшетау', division: 6, director: 'Директор Шесть', manager: 'Первая А. А.' },
    { id: 'Степная', name: 'Аптека Степная', city: 'Алматы', division: 10, director: 'Директор Десять', manager: 'Третья В. В.' },
    { id: 'Склад', name: 'Склад', city: '', division: null, director: '' },
  ],
})

/** ePharm saw nearly every receipt of the network in both periods: its own growth can be shown. */
export const reliableData = (): SalesReportDto => ({ ...salesData(), coverage: { nowPct: 96, beforePct: 95 } })

const n = (amount: number, promoAmount = 0, receipts = 10) => ({ receipts, amount, promoAmount })

/** The whole network from Standard-N, both periods loaded; «sn:77» is a pharmacy without an ePharm card. */
export const networkData = (complete = true): SalesReportDto => ({
  ...salesData(),
  coverage: { nowPct: 80, beforePct: 40 },
  network: {
    from: '2026-12-08',
    to: '2026-12-13',
    previousFrom: '2026-12-02',
    previousTo: '2026-12-07',
    days: 6,
    heldDays: 6,
    previousHeldDays: complete ? 6 : 2,
    complete,
    cells: [
      { pharmacyId: 'Абая', now: n(5000, 1000), before: n(4000, 800) },
      { pharmacyId: 'Степная', now: n(3000, 500), before: n(3000, 500) },
      { pharmacyId: 'sn:77', now: n(2000, 0), before: n(1000, 0) },
    ],
    daily: [
      { date: '2026-12-12', receipts: 15, amount: 4000, promoAmount: 700 },
      { date: '2026-12-13', receipts: 15, amount: 6000, promoAmount: 800 },
    ],
    pharmacies: [
      { id: 'Абая', name: 'Аптека Абая', city: 'Алматы', division: 6, director: 'Директор Шесть', manager: 'Первая А. А.' },
      { id: 'Степная', name: 'Аптека Степная', city: 'Алматы', division: 10, director: 'Директор Десять', manager: 'Третья В. В.' },
      { id: 'sn:77', name: 'Аптека 77', city: 'Астана', division: null, director: '' },
    ],
  },
})
