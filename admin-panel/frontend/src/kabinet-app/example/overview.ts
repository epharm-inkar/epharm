// The figures by pharmacy with the examples counted in: complaints and tasks.

import type { Overview } from '../api'
import { exampleComplaints } from './complaints'
import { exampleTasks } from './tasks'

export function withExamples(d: Overview): Overview {
  const open = exampleComplaints(d.pharmacies).filter((c) => c.signal.status !== 'resolved')
  const complaints = new Map<number, number>()
  for (const c of open) if (c.signal.profileId) complaints.set(c.signal.profileId, (complaints.get(c.signal.profileId) ?? 0) + 1)
  const load = new Map<number, [number, number]>()
  for (const t of exampleTasks(d.pharmacies).filter((x) => !x.cancelled)) {
    for (const x of t.targets ?? []) {
      if (!x.profileId || t.executor !== 'pharmacy' || (x.status !== 'new' && x.status !== 'returned')) continue
      const [n, late] = load.get(x.profileId) ?? [0, 0]
      load.set(x.profileId, [n + 1, late + (t.late ? 1 : 0)])
    }
  }
  return {
    ...d, openComplaints: open.length,
    pharmacies: d.pharmacies.map((p) => ({ ...p, openComplaints: complaints.get(p.profileId) ?? 0, openTasks: load.get(p.profileId)?.[0] ?? 0, lateTasks: load.get(p.profileId)?.[1] ?? 0 })),
  }
}
