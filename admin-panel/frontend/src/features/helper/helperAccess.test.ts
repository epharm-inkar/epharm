import { describe, expect, it } from 'vitest'
import { adminNavigationForRole } from '@/app/adminNavigation'
import { helperMenuFor } from './helperAccess'

describe('assistant menu', () => {
  it('is offered to the shared HQ account only', () => {
    expect(helperMenuFor(' Admin@ePharm.kz ')).toBe(true)
    expect(helperMenuFor('lms@epharm.kz')).toBe(false)
    const ids = (helper: boolean) => adminNavigationForRole('HQ_HEAD', { helper }).flatMap((m) => m.items.map((i) => i.id))
    expect(ids(true)).toContain('helper')
    expect(ids(false)).not.toContain('helper')
  })
})
