// The table of the network: the same figures by division, by manager and by pharmacy, all from one list of pharmacies.

import type { Pharmacy, View } from './api'
import { change, share } from './format'

export type Level = 'division' | 'manager' | 'pharmacy'

export interface Row {
  id: string
  title: string
  sub: string
  view: View
  pharmacies: number
  amount: number
  amountBefore: number
  change: number | null
  rating: number | null
  /** Bad reviews (1-2 stars) of the last 30 days, and out of how many. */
  negative: number
  reviews: number
  course: number | null
  coursePeople: number
  coursePassed: number
  complaints: number
  tasks: number
  late: number
}

const sum = (list: Pharmacy[], pick: (p: Pharmacy) => number) => list.reduce((a, p) => a + pick(p), 0)

export const placeOf = (p: { city: string; address: string }) =>
  [p.city, p.address].filter(Boolean).join(', ') || 'адрес не указан'

function row(id: string, title: string, sub: string, view: View, list: Pharmacy[]): Row {
  const rated = list.filter((p) => p.rating?.rating != null)
  const amount = sum(list, (p) => p.figures.amount)
  const amountBefore = sum(list, (p) => p.figures.amountBefore)
  const coursePeople = sum(list, (p) => p.coursePeople)
  const coursePassed = sum(list, (p) => p.coursePassed)
  return {
    id, title, sub, view, pharmacies: list.length, amount, amountBefore,
    change: change(amount, amountBefore),
    // A plain average of the pharmacies, as in the table for the management.
    rating: rated.length ? sum(rated, (p) => p.rating?.rating ?? 0) / rated.length : null,
    negative: sum(list, (p) => p.rating?.negativeMonth ?? 0),
    reviews: sum(list, (p) => p.rating?.reviewsMonth ?? 0),
    course: share(coursePassed, coursePeople), coursePeople, coursePassed,
    complaints: sum(list, (p) => p.openComplaints),
    tasks: sum(list, (p) => p.openTasks),
    late: sum(list, (p) => p.lateTasks),
  }
}

export const total = (list: Pharmacy[]): Row => row('', '', '', { role: 'director', id: null }, list)

export function rowsOf(list: Pharmacy[], level: Level): Row[] {
  if (level === 'pharmacy') {
    return list.map((p) => {
      const id = String(p.profileId)
      return row(id, `№ ${p.profileId}`, placeOf(p), { role: 'pharmacy', id }, [p])
    })
  }
  const by = new Map<string, Pharmacy[]>()
  for (const p of list) {
    const k = level === 'division' ? (p.division == null ? '' : String(p.division)) : p.manager
    by.set(k, [...(by.get(k) ?? []), p])
  }
  const rows = [...by].filter(([k]) => k).map(([k, group]) => {
    const n = group.length
    if (level === 'manager') return row(k, k, `${n} апт.`, { role: 'manager', id: k }, group)
    return row(k, group.find((p) => p.director)?.director || `Дивизион ${k}`, `дивизион ${k}, ${n} апт.`, { role: 'division', id: k }, group)
  })
  return rows.sort((a, b) => (level === 'division' ? Number(a.id) - Number(b.id) : a.title.localeCompare(b.title, 'ru')))
}

export function cell(r: Row, key: string): number | string | null {
  switch (key) {
    case 'title': return r.title
    case 'amount': return r.amount
    case 'change': return r.change
    case 'rating': return r.rating
    case 'negative': return r.negative
    case 'course': return r.course
    case 'complaints': return r.complaints
    case 'tasks': return r.late * 1000 + r.tasks
    default: return null
  }
}
