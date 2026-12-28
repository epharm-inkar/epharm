// Who deals with a complaint now. The same steps as the messages of the server (KabinetNotices.ladder): first the manager of the
// pharmacy, after a day the division head, after two days the director. An urgent one goes to the manager and the division head at
// once, and to the director if nobody took it for three hours.

import type { Complaint, People } from './api'

export type DutyRole = 'manager' | 'division' | 'director'
export interface Step { role: DutyRole; name: string; from: number }
export interface Duty {
  steps: Step[]
  /** Whose turn it is; null for a closed one. */
  now: Step | null
  /** Who joins next and in how many hours. */
  next: { step: Step; hours: number } | null
}
export const DUTY_TITLE: Record<DutyRole, string> = { manager: 'МАС', division: 'Дивизионер', director: 'Директор' }
export const DUTY_TO: Record<DutyRole, string> = { manager: 'МАС', division: 'дивизионеру', director: 'директору' }

const TO_DIVISION = 24
const TO_DIRECTOR = 48
const URGENT_TO_DIRECTOR = 3

export function dutyOf(c: Complaint, people?: People): Duty {
  const steps: Step[] = []
  if (c.manager) steps.push({ role: 'manager', name: c.manager, from: 0 })
  if (c.division !== null) {
    steps.push({ role: 'division', name: people?.divisions.find((d) => d.number === c.division)?.director || `дивизион ${c.division}`, from: c.urgent || !c.manager ? 0 : TO_DIVISION })
  }
  steps.push({ role: 'director', name: 'вся сеть', from: !steps.length ? 0 : c.urgent ? URGENT_TO_DIRECTOR : TO_DIRECTOR })
  if (c.signal.status === 'resolved') return { steps, now: null, next: null }
  // An urgent complaint somebody took stays with that person.
  const can = c.urgent && c.signal.status === 'in_work' ? steps.filter((s) => s.role !== 'director' || steps.length === 1) : steps
  const reached = can.filter((s) => c.hours >= s.from)
  // Of those told at once the manager is the one who acts, the division head only watches.
  const last = Math.max(...reached.map((s) => s.from))
  const now = reached.find((s) => s.from === last) ?? can[0]
  const later = can.find((s) => s.from > c.hours)
  return { steps, now, next: later ? { step: later, hours: Math.max(1, Math.ceil(later.from - c.hours)) } : null }
}
