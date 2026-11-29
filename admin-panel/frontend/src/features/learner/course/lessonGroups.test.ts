import { describe, expect, it } from 'vitest'
import { lessonGroups, lessonGroupsDone } from './lessonGroups'

const petrovax = [
  { id: 'about', kind: 'video' },
  ...[1, 2, 3, 4, 5, 6, 7].flatMap((n) => [
    { id: `v${n}`, kind: 'video' },
    { id: `q${n}`, kind: 'quiz' },
  ]),
  { id: 'cheat', kind: 'video' },
  { id: 'final', kind: 'test' },
]

describe('lessonGroups', () => {
  it('counts a video and its mini-test as one lesson (Petrovax: 17 records, 10 lessons)', () => {
    const groups = lessonGroups(petrovax)
    expect(groups.total).toBe(10)
    expect(groups.numberOf.about).toBe(1)
    expect(groups.numberOf.v1).toBe(2)
    expect(groups.numberOf.q1).toBe(2)
    expect(groups.joined.q1).toBe(true)
    expect(groups.numberOf.final).toBe(10)
    expect(groups.joined.final).toBe(false)
  })

  it('keeps a quiz that opens the course or follows another test on its own', () => {
    const groups = lessonGroups([
      { id: 'a', kind: 'quiz' },
      { id: 'b', kind: 'quiz' },
      { id: 'c', kind: 'text' },
      { id: 'd', kind: 'quiz' },
      { id: 'e', kind: 'quiz' },
    ])
    expect(groups.total).toBe(4)
    expect(groups.joined).toEqual({ a: false, b: false, c: false, d: true, e: false })
  })

  it('handles an empty course', () => {
    expect(lessonGroups([]).total).toBe(0)
  })

  it('counts a lesson as done only when its video and test are both done', () => {
    const done = new Set(['about', 'v1'])
    expect(lessonGroupsDone(petrovax, (lesson) => done.has(lesson.id))).toBe(1)
    done.add('q1')
    expect(lessonGroupsDone(petrovax, (lesson) => done.has(lesson.id))).toBe(2)
  })
})
