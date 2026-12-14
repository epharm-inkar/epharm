import { describe, expect, it } from 'vitest'
import { adminNavigationForRole } from '@/app/adminNavigation'
import { growth, money, plural, signed, tone } from './format'
import { helperMenuFor } from './helperAccess'
import { squarify } from './treemap'

describe('helper format', () => {
  it('reads money and growth as people say them', () => {
    expect(growth(1125, 1000)).toBe(12.5)
    expect(growth(10, 0)).toBeNull()
    expect(signed(12.5)).toBe('+12,5%')
    expect(signed(-3)).toBe('−3%')
    expect(signed(null)).toBe('—')
    expect(money(3_827_530_135)).toBe('3,8 млрд ₸')
    expect(money(1_234_567)).toBe('1,2 млн ₸')
    expect(money(45_300).replace(/\s/g, ' ')).toBe('45 300 ₸')
    expect(plural(21, 'аптека', 'аптеки', 'аптек')).toBe('аптека')
    expect(plural(12, 'аптека', 'аптеки', 'аптек')).toBe('аптек')
  })

  it('colours growth on a seven-step scale', () => {
    expect(tone(null)).toBe('none')
    expect(tone(-20)).toBe('down3')
    expect(tone(0.5)).toBe('flat')
    expect(tone(20)).toBe('up3')
  })
})

describe('treemap', () => {
  it('fills the box exactly, bigger values get bigger tiles', () => {
    const tiles = squarify(
      [6, 6, 4, 3, 2, 2, 1].map((v, i) => ({ value: v, data: i })),
      600,
      400,
    )
    expect(tiles).toHaveLength(7)
    const area = tiles.reduce((a, t) => a + t.w * t.h, 0)
    expect(area).toBeCloseTo(600 * 400, 3)
    tiles.forEach((t) => {
      expect(t.x).toBeGreaterThanOrEqual(-1e-6)
      expect(t.y).toBeGreaterThanOrEqual(-1e-6)
      expect(t.x + t.w).toBeLessThanOrEqual(600 + 1e-6)
      expect(t.y + t.h).toBeLessThanOrEqual(400 + 1e-6)
    })
    const big = tiles.find((t) => t.data === 0)
    const small = tiles.find((t) => t.data === 6)
    expect((big?.w ?? 0) * (big?.h ?? 0)).toBeGreaterThan((small?.w ?? 0) * (small?.h ?? 0))
  })

  it('skips zero and empty input', () => {
    expect(squarify([{ value: 0, data: 1 }], 100, 100)).toEqual([])
    expect(squarify([{ value: 5, data: 1 }], 0, 100)).toEqual([])
  })
})

describe('helper navigation', () => {
  it('shows the assistant only when the server allows it', () => {
    const ids = (helper: boolean) =>
      adminNavigationForRole('HQ_HEAD', { helper }).flatMap((m) => m.items.map((i) => i.id))
    expect(ids(true)).toContain('helper')
    expect(ids(false)).not.toContain('helper')
    expect(adminNavigationForRole('HQ_HEAD', { helper: false }).map((m) => m.id)).not.toContain('helper')
  })

  it('offers the menu item to the shared HQ account only', () => {
    expect(helperMenuFor('admin@epharm.kz')).toBe(true)
    expect(helperMenuFor(' Admin@ePharm.kz ')).toBe(true)
    expect(helperMenuFor('lms@epharm.kz')).toBe(false)
    expect(helperMenuFor(undefined)).toBe(false)
  })
})
