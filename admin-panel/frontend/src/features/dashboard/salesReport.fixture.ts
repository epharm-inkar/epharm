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
    { id: 'Абая', name: 'Аптека Абая', city: 'Алматы', division: 6, director: 'Директор Шесть' },
    { id: 'Кокшетау', name: 'Аптека Кокшетау', city: 'Кокшетау', division: 6, director: 'Директор Шесть' },
    { id: 'Степная', name: 'Аптека Степная', city: 'Алматы', division: 10, director: 'Директор Десять' },
    { id: 'Склад', name: 'Склад', city: '', division: null, director: '' },
  ],
})
