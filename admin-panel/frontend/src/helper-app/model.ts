// Shapes the sales report into what the studio draws: clusters of the constellation, groups, rankings.

import type { HelperPeople, HelperPharmacy, HelperReport, HelperRole } from './api'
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

export interface Peer {
  role: HelperRole
  id: string
  title: string
}

/**
 * Who the arrows switch to at a meeting (Sasha 17.12.2026: «переключились на него, потом на другого, потом на третьего»):
 * the next division for a division, the next manager of the same division for a manager. Nothing for the network.
 */
export function peersOf(view: View, people: HelperPeople | undefined): Peer[] {
  if (!people) return []
  if (view.role === 'division') {
    return people.divisions.map((d) => ({ role: 'division' as const, id: String(d.number), title: `Дивизион ${d.number}` }))
  }
  if (view.role === 'manager') {
    const mine = people.managers.find((m) => m.name === view.id)?.divisions ?? []
    const same = people.managers.filter((m) => mine.length === 0 || m.divisions.some((d) => mine.includes(d)))
    return same.map((m) => ({ role: 'manager' as const, id: m.name, title: m.name }))
  }
  return []
}

/** The peer [step] places away from the current one, or null at either end. */
export function stepPeer(peers: Peer[], view: View, step: 1 | -1): Peer | null {
  const at = peers.findIndex((p) => p.role === view.role && p.id === view.id)
  if (at < 0) return null
  return peers[at + step] ?? null
}
