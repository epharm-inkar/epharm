type Ordered = {
  status: string
  startedAt?: string | null
  progressPct: number
  priority?: string
  dueAt?: string | null
}

const DAY_MS = 24 * 60 * 60 * 1000
/** A deadline this close goes before everything else. */
const SOON_DAYS = 14
const PRIORITY: Record<string, number> = { critical: 4, high: 3, normal: 2, low: 1 }

/** Days left to the deadline (the last day is 0), or null without a deadline or after it. */
export function daysToDeadline(course: { dueAt?: string | null }, now: number): number | null {
  if (!course.dueAt) return null
  const left = new Date(course.dueAt).getTime() - now
  return left >= 0 ? Math.floor(left / DAY_MS) : null
}

/**
 * Unfinished first; a course whose deadline is near before the rest. On 22.12.2026 an overdue November course stood above
 * the one due on 31 December for 723 people: an earlier date won, even one that had passed.
 */
export function compareCourses(left: Ordered, right: Ordered, now: number) {
  const done = (course: Ordered) => Number(course.status === 'completed')
  const soon = (course: Ordered) => {
    const days = daysToDeadline(course, now)
    return Number(days !== null && days <= SOON_DAYS)
  }
  const started = (course: Ordered) =>
    Number(!!course.startedAt || course.progressPct > 0 || course.status === 'in_progress')
  const priority = (course: Ordered) => PRIORITY[course.priority ?? ''] ?? 2
  const due = (course: Ordered) => new Date(course.dueAt ?? '9999-12-31').getTime()
  return (
    done(left) - done(right) ||
    soon(right) - soon(left) ||
    started(right) - started(left) ||
    priority(right) - priority(left) ||
    due(left) - due(right)
  )
}
