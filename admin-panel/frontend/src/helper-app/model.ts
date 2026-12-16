// Shapes the sales report into what the studio draws: clusters of the constellation, groups, rankings.

import type { HelperPharmacy, HelperReport, HelperRole } from './api'
import { growth } from './format'
import { cityPoint } from './geo'
import type { MapCity } from './viz/KzMap'

export type Section = 'sales' | 'products' | 'voice' | 'listening'

export interface View {
  role: HelperRole
  id: string | null
  days: 7 | 28
}

export interface Group {
  id: string
  role: HelperRole
  short: string
  title: string
  person: string
  amount: number
  before: number
  growth: number | null
  pharmacies: HelperPharmacy[]
  falling: number
}

export const pharmacyGrowth = (p: HelperPharmacy) => growth(p.figures.amount, p.figures.amountBefore)

export function initials(name: string): string {
  const parts = name.replace(/\./g, ' ').split(/\s+/).filter(Boolean)
  return (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')
}

/** One level down from the view: divisions for the director, managers for a division, cities for a manager. */
export function groupsOf(report: HelperReport): Group[] {
  const role = report.scope.role
  const by = new Map<string, HelperPharmacy[]>()
  const keyOf = (p: HelperPharmacy) =>
    role === 'director' ? (p.division == null ? '—' : String(p.division)) : role === 'division' ? p.manager || '—' : p.city || '—'
  report.pharmacies.forEach((p) => {
    const k = keyOf(p)
    by.set(k, [...(by.get(k) ?? []), p])
  })
  const groups = [...by.entries()].map(([k, list]) => {
    const amount = list.reduce((s, p) => s + p.figures.amount, 0)
    const before = list.reduce((s, p) => s + p.figures.amountBefore, 0)
    const g: Group = {
      id: k,
      role: role === 'director' ? 'division' : role === 'division' ? 'manager' : 'pharmacy',
      short: role === 'director' ? k : role === 'division' ? initials(k) : k.slice(0, 3),
      title: role === 'director' ? (k === '—' ? 'Без дивизиона' : `Дивизион ${k}`) : role === 'division' ? (k === '—' ? 'МАС не назначен' : k) : k,
      person: role === 'director' ? list[0]?.director ?? '' : role === 'division' ? `${list.length} аптек` : '',
      amount,
      before,
      growth: growth(amount, before),
      pharmacies: [...list].sort((a, b) => (pharmacyGrowth(a) ?? 0) - (pharmacyGrowth(b) ?? 0)),
      falling: list.filter((p) => (pharmacyGrowth(p) ?? 0) <= -5).length,
    }
    return g
  })
  return groups.sort((a, b) => (role === 'director' ? Number(a.id) - Number(b.id) || a.id.localeCompare(b.id) : b.amount - a.amount))
}

/** Where a finding of the AI leads in the studio. */
export function sectionOfTab(tab: string): Section {
  if (tab === 'pharmacies') return 'sales'
  if (tab === 'signals') return 'voice'
  return 'products'
}

export interface City extends MapCity {
  list: HelperPharmacy[]
  before: number
}

/** Pharmacies of the view by city; towns missing from the map's list come back apart. */
export function citiesOf(pharmacies: HelperPharmacy[]): { mapped: City[]; unmapped: City[] } {
  const by = new Map<string, HelperPharmacy[]>()
  pharmacies.forEach((p) => {
    const name = p.city || 'Город не указан'
    by.set(name, [...(by.get(name) ?? []), p])
  })
  const mapped: City[] = []
  const unmapped: City[] = []
  by.forEach((list, name) => {
    const amount = list.reduce((s, p) => s + p.figures.amount, 0)
    const before = list.reduce((s, p) => s + p.figures.amountBefore, 0)
    const pt = cityPoint(name)
    const city: City = { name, x: pt?.x ?? 0, y: pt?.y ?? 0, amount, before, growth: growth(amount, before), pharmacies: list.length, list }
    if (pt) mapped.push(city)
    else unmapped.push(city)
  })
  return { mapped, unmapped }
}
