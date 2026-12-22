import { describe, expect, it } from 'vitest'
import { adminNavigationForRole, activeNavigationItem } from './adminNavigation'
import { SECTION_ROUTES } from './routes'
import { sectionIdsForRole } from './accessPolicy'

/** Out of the menu: Rules Engine (26.11.2026), lift, and what the owner removed on 17.12.2026. */
const OUT_OF_MENU = ['lms', 'rules', 'lift', 'reconcile', 'pharmacies', 'pharmacists', 'storefront', 'ai_exam']

describe('admin navigation after the 17.12.2026 simplification', () => {
  it('keeps every other authorized section and the training tabs', () => {
    const items = adminNavigationForRole('HQ_HEAD').flatMap((module) => module.items)
    for (const id of sectionIdsForRole('HQ_HEAD').filter(
      (id) => !OUT_OF_MENU.includes(id) && !id.startsWith('merch_'),
    ))
      expect(items.some((item) => item.path === SECTION_ROUTES[id])).toBe(true)
    for (const id of OUT_OF_MENU.filter((id) => id !== 'lms'))
      expect(items.some((item) => item.path === SECTION_ROUTES[id as keyof typeof SECTION_ROUTES])).toBe(false)
    expect(items.filter((item) => item.trainingTab).map((item) => item.label)).toEqual([
      'Курсы',
      'Отчёты',
      'Сертификаты',
    ])
    expect(items.some((item) => item.path === '/dashboard/reports')).toBe(false)
    expect(items.some((item) => item.path?.startsWith('/learn'))).toBe(false)
  })

  it('orders the modules as the owner approved, without «Фармацевты»', () => {
    expect(adminNavigationForRole('HQ_HEAD').map((module) => module.id)).toEqual([
      'analytics',
      'motivation',
      'training',
      'network',
      'merch',
      'management',
    ])
    const network = adminNavigationForRole('HQ_HEAD').find((module) => module.id === 'network')!
    expect(network.items.map((item) => item.path)).toEqual(['/screens', '/fulfillment'])
  })

  it('shows merchandising greyed out even with every merch capability', () => {
    for (const role of ['HQ_HEAD', 'SYSTEM_ADMIN', 'REGIONAL_MANAGER'] as const) {
      const merch = adminNavigationForRole(role, {
        inventory: true,
        placements: true,
        tasks: true,
      }).find((module) => module.id === 'merch')!
      expect(merch.items.length).toBeGreaterThan(0)
      expect(merch.items.every((item) => !item.available && !item.path)).toBe(true)
    }
  })

  it('never grants the merch scope from a role or empty grants', () => {
    for (const role of ['HQ_HEAD', 'SYSTEM_ADMIN', 'REGIONAL_MANAGER'] as const) {
      expect(sectionIdsForRole(role)).not.toContain('merch_inventory')
    }
    const regional = adminNavigationForRole('REGIONAL_MANAGER', true)
    expect(regional.map((module) => module.id)).toEqual(['training', 'merch'])
    expect(
      regional.flatMap((module) => module.items).some((item) => item.section === 'finance'),
    ).toBe(false)
  })

  it('marks only its own tab active on the analytics reports and the training tabs', () => {
    const items = adminNavigationForRole('HQ_HEAD').flatMap((module) => module.items)
    const activeIds = (section: 'dashboard' | 'lms', tab: 'courses' | 'certificates', path: string) =>
      items.filter((item) => activeNavigationItem(item, section, tab, path)).map((item) => item.id)
    expect(activeIds('dashboard', 'courses', '/dashboard/reports')).toEqual([])
    expect(activeIds('dashboard', 'courses', '/dashboard/pharmacists')).toEqual(['pharmacist_report'])
    expect(activeIds('dashboard', 'courses', '/dashboard/promo-products')).toEqual(['promo_report'])
    expect(activeIds('dashboard', 'courses', '/dashboard/sales')).toEqual(['sales_report'])
    expect(activeIds('dashboard', 'courses', '/dashboard')).toEqual(['dashboard'])
    expect(activeIds('lms', 'certificates', '/lms')).toEqual(['training_certificates'])
  })
})
