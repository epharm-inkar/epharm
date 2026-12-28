// Any list of pharmacies or people added up by division head, manager, pharmacy.

import type { Place, View } from './api'
import { headOf, placeOf, type Level } from './groups'

export type { Level }
export const LEVEL_TITLE: Record<Level, string> = { division: 'Дивизионеры', manager: 'МАС', pharmacy: 'Аптеки' }

export const levelsOf = (view: View): Level[] =>
  view.role === 'director' ? ['division', 'manager', 'pharmacy'] : view.role === 'division' ? ['manager', 'pharmacy'] : ['pharmacy']

export interface Group<T> {
  id: string
  title: string
  sub: string
  /** Where a click leads. */
  to: string
  list: T[]
}

export function groupBy<T extends Place>(list: T[], level: Level): Group<T>[] {
  const by = new Map<string, T[]>()
  for (const x of list) {
    const id = level === 'pharmacy' ? String(x.profileId) : level === 'division' ? (x.division == null ? '' : String(x.division)) : x.manager
    if (!id) continue
    const old = by.get(id)
    if (old) old.push(x)
    else by.set(id, [x])
  }
  return [...by].map(([id, items]) => {
    const p = items[0]
    if (level === 'pharmacy') return { id, title: `№ ${id}`, sub: placeOf(p), to: `pharmacy/${id}`, list: items }
    if (level === 'manager') return { id, title: id, sub: 'МАС', to: `?as=${encodeURIComponent(`manager:${id}`)}`, list: items }
    return { id, title: headOf(items) || `Дивизион ${id}`, sub: `дивизион ${id}`, to: `?as=${encodeURIComponent(`division:${id}`)}`, list: items }
  })
}
