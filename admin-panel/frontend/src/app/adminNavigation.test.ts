import { describe, expect, it } from 'vitest'
import { adminNavigationForRole, activeNavigationItem } from './adminNavigation'
import { SECTION_ROUTES } from './routes'
import { sectionIdsForRole } from './accessPolicy'

describe('unified navigation preserves route identities and separate boundaries', () => {
  it('keeps every authorized legacy section and all training tabs', () => {
    const items = adminNavigationForRole('HQ_HEAD').flatMap((module) => module.items)
    // Rules Engine left the menu on 26.11.2026 (owner); its route still works.
    for (const id of sectionIdsForRole('HQ_HEAD').filter((id) => id !== 'lms' && id !== 'rules' && id !== 'lift'))
      expect(items.some((item) => item.path === SECTION_ROUTES[id])).toBe(true)
    expect(items.some((item) => item.path === SECTION_ROUTES.rules)).toBe(false)
    expect(items.filter((item) => item.trainingTab)).toHaveLength(10)
    expect(items.some((item) => item.path === '/dashboard/reports')).toBe(false)
    expect(items.some((item) => item.path?.startsWith('/learn'))).toBe(false)
  })
  it('never grants the new scope from a role or empty grants', () => {
    for (const role of ['HQ_HEAD', 'SYSTEM_ADMIN', 'REGIONAL_MANAGER'] as const) {
      expect(
        adminNavigationForRole(role)
          .flatMap((module) => module.items)
          .some((item) => item.section === 'merch_inventory'),
      ).toBe(false)
      expect(sectionIdsForRole(role)).not.toContain('merch_inventory')
    }
    const regional = adminNavigationForRole('REGIONAL_MANAGER', true)
    expect(regional.map((module) => module.id)).toEqual(['training', 'merch'])
    expect(
      regional.flatMap((module) => module.items).some((item) => item.section === 'finance'),
    ).toBe(false)
  })
  it('enables placements independently from inventory for an explicitly authorized regional manager', () => {
    const merch = adminNavigationForRole('REGIONAL_MANAGER', { placements: true }).find(
      (module) => module.id === 'merch',
    )!
    expect(merch.items.filter((item) => item.available).map((item) => item.path)).toEqual([
      '/merch/placements',
    ])
    expect(merch.items.some((item) => item.section === 'merch_inventory')).toBe(false)
  })
  it('keeps lift and campaign reports out of the menu, the dashboard is not active on the reports link', () => {
    const items = adminNavigationForRole('HQ_HEAD').flatMap((module) => module.items)
    expect(items.map((item) => item.id)).not.toContain('campaign_reports')
    expect(items.map((item) => item.id)).not.toContain('lift')
    expect(
      activeNavigationItem(
        items.find((item) => item.id === 'dashboard')!,
        'dashboard',
        'overview',
        '/dashboard/reports',
      ),
    ).toBe(false)
    // The report by pharmacist is a tab of «Аналитика»: on its page only its own tab is active.
    expect(
      items
        .filter((item) => activeNavigationItem(item, 'dashboard', 'overview', '/dashboard/pharmacists'))
        .map((item) => item.id),
    ).toEqual(['pharmacist_report'])
    expect(
      items
        .filter((item) => activeNavigationItem(item, 'dashboard', 'overview', '/dashboard/promo-products'))
        .map((item) => item.id),
    ).toEqual(['promo_report'])
    expect(
      items
        .filter((item) => activeNavigationItem(item, 'dashboard', 'overview', '/dashboard/sales'))
        .map((item) => item.id),
    ).toEqual(['sales_report'])
    expect(
      items
        .filter((item) => activeNavigationItem(item, 'dashboard', 'overview', '/dashboard'))
        .map((item) => item.id),
    ).toEqual(['dashboard'])
    expect(
      items
        .filter((item) => activeNavigationItem(item, 'lms', 'results', '/lms'))
        .map((item) => item.id),
    ).toEqual(['training_results'])
  })
  it('keeps retired shared-code operations out of navigation despite a previous server capability', () => {
    for (const role of ['SYSTEM_ADMIN', 'HQ_HEAD', 'REGIONAL_MANAGER'] as const) {
      const items = adminNavigationForRole(role, { staffAccess: true, tasks: true }).flatMap(
        (module) => module.items,
      )
      expect(
        items.some((item) => item.id === 'staff_access' || item.path === '/merch/staff-access'),
      ).toBe(false)
      expect(items.find((item) => item.id === 'merch_tasks')?.available).toBe(true)
      expect(
        activeNavigationItem(
          items.find((item) => item.id === 'merch_tasks')!,
          'merch_tasks',
          'overview',
          '/merch/staff-access',
        ),
      ).toBe(false)
    }
  })
})
