import { expect, it } from 'vitest'
import { compareCourses, daysToDeadline } from './courseOrder'

const now = Date.parse('2026-12-22T06:00:00Z')
const course = (id: string, rest = {}) => ({ id, status: 'not_started', progressPct: 0, ...rest })

it('puts a near deadline before an overdue course and a started one', () => {
  const list = [
    course('fire', { dueAt: '2026-11-03T18:59:59Z' }),
    course('intro', { progressPct: 20 }),
    course('petrovax', { dueAt: '2026-12-31T18:59:59Z' }),
    course('done', { status: 'completed', dueAt: '2026-12-23T00:00:00Z' }),
  ]
  expect(list.sort((a, b) => compareCourses(a, b, now)).map(({ id }) => id)).toEqual([
    'petrovax',
    'intro',
    'fire',
    'done',
  ])
})

it('counts the days left, none after the deadline', () => {
  expect(daysToDeadline({ dueAt: '2026-12-31T18:59:59Z' }, now)).toBe(9)
  expect(daysToDeadline({ dueAt: '2026-12-22T18:59:59Z' }, now)).toBe(0)
  expect(daysToDeadline({ dueAt: '2026-12-21T18:59:59Z' }, now)).toBeNull()
  expect(daysToDeadline({}, now)).toBeNull()
})
