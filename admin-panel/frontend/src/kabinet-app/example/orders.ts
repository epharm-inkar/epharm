// Made-up orders for looking at «Спасённые продажи» before the order button is on the tills.

import type { Place, Rescue } from '../api'
import { chance, staffOf } from './base'

const GOODS: [string, number][] = [
  ['Нурофен Экспресс Форте капс. №20', 4_850], ['Магне B6 премиум таб. №60', 9_900], ['Энтерожермина 5 мл №20', 8_700], ['Аквалор Горло спрей 125 мл', 5_600],
  ['Креон 25000 капс. №20', 7_350], ['Детралекс 1000 мг №30', 15_200], ['Супрадин таб. №30', 8_100], ['Эссенциале форте Н №100', 14_600],
]
export function exampleOrders(places: Place[], days: number, now = Date.now()): Rescue[] {
  const out: Rescue[] = []
  places.forEach((p, i) => {
    const near = places[(i + 1) % places.length]
    for (let k = 0; k < Math.floor(chance(p.profileId) * 16); k++) {
      const seed = p.profileId * 31 + k * 7
      const back = Math.floor(chance(seed) * 90)
      if (back >= days) continue
      const [product, price] = GOODS[Math.floor(chance(seed + 1) * GOODS.length)]
      const luck = chance(seed + 2)
      const name = staffOf(p.profileId, k % 2)
      out.push({
        id: `example-${p.profileId}-${k}`, profileId: p.profileId, pharmacistId: `${p.profileId}-${name}`, pharmacist: name, product,
        amount: price * (chance(seed + 3) > 0.75 ? 2 : 1), way: chance(seed + 4) > 0.45 ? 'courier' : 'pickup', fromProfileId: near.profileId,
        fromPlace: [near.city, near.address].filter(Boolean).join(', '), status: luck > 0.3 ? 'done' : luck > 0.18 ? 'paid' : luck > 0.1 ? 'waiting' : 'cancelled',
        createdAt: new Date(now - back * 86_400_000 - k * 3_600_000).toISOString(),
      })
    }
  })
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
