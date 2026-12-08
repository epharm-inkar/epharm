// UI audit (09.12.2026): every admin section at phone (375) and desktop (1440) width, with real seeded data.
// It saves a screenshot and a report per page (owner's request to check the admin against design guidelines).
// Rules checked, after Apple HIG and WCAG 2.2:
// - no horizontal page scroll and no visible element past the right edge (phone first: 92% of visitors);
// - text cut without an ellipsis;
// - tap targets at least 24 px (WCAG 2.5.8 minimum; HIG recommends 44 pt on touch screens), counting a hit area a
//   ::before or ::after widens (HelpTip's 18 px "?" answers on 34 px).
// The first two fail the test: on 09.12.2026 no page broke them. Small targets are reported only: most are controls
// inside table rows, which WCAG 2.5.8 allows by spacing.

import type { Page, TestInfo } from '@playwright/test'
import { expect, test } from './fixtures'

const ROUTES = [
  '/dashboard', '/dashboard/pharmacists', '/dashboard/promo-products', '/dashboard/reports',
  '/promo', '/rules', '/screens', '/pharmacies', '/pharmacists', '/reconcile', '/finance', '/finance/ledger',
  '/fulfillment', '/lms', '/lift', '/banners', '/storefront', '/settings', '/staff', '/account',
  '/merch/placements', '/merch/tasks', '/merch/inventory', '/merch/staff',
]

const VIEWPORTS = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'desktop', width: 1440, height: 900 },
] as const

type Finding = { rule: string; where: string; detail: string }

const HARD_RULES = new Set(['page-scrolls-sideways', 'past-right-edge', 'text-cut-without-ellipsis'])

async function audit(page: Page): Promise<Finding[]> {
  return page.evaluate(() => {
    const findings: { rule: string; where: string; detail: string }[] = []
    const label = (el: Element) => {
      const text = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.tagName).trim()
      return `${el.tagName.toLowerCase()} «${text.replace(/\s+/g, ' ').slice(0, 40)}»`
    }
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'
    }
    const width = window.innerWidth
    if (document.documentElement.scrollWidth > width + 1)
      findings.push({ rule: 'page-scrolls-sideways', where: 'page', detail: `${document.documentElement.scrollWidth} > ${width}` })
    // Elements past the right edge, outside a container that scrolls on purpose (tables in overflow-x:auto).
    const scrollsOnPurpose = (el: Element) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX
        if (o === 'auto' || o === 'scroll' || o === 'hidden') return true
      }
      return false
    }
    let past = 0
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      if (past >= 10 || !visible(el) || el.children.length > 0) continue
      const r = el.getBoundingClientRect()
      if (r.right > width + 1 && !scrollsOnPurpose(el)) {
        past++
        findings.push({ rule: 'past-right-edge', where: label(el), detail: `right ${Math.round(r.right)} > ${width}` })
      }
    }
    let small = 0
    for (const el of Array.from(document.querySelectorAll('button, a[href], input, select, [role="button"], [role="tab"]'))) {
      if (small >= 15 || !visible(el)) continue
      if ((el as HTMLInputElement).type === 'hidden') continue
      const r = el.getBoundingClientRect()
      // A hit area widened by an absolutely placed pseudo element with negative insets.
      let w = r.width
      let h = r.height
      for (const pseudo of ['::before', '::after']) {
        const p = getComputedStyle(el, pseudo)
        if (p.content === 'none' || p.position !== 'absolute') continue
        const out = (v: string) => Math.max(0, -(parseFloat(v) || 0))
        w = Math.max(w, r.width + out(p.left) + out(p.right))
        h = Math.max(h, r.height + out(p.top) + out(p.bottom))
      }
      if (w < 24 || h < 24) {
        small++
        findings.push({ rule: 'tap-target-under-24px', where: label(el), detail: `${Math.round(w)}x${Math.round(h)}` })
      }
    }
    let cut = 0
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      if (cut >= 10 || !visible(el) || el.children.length > 0) continue
      const h = el as HTMLElement
      const s = getComputedStyle(h)
      if (h.scrollWidth > h.clientWidth + 1 && s.overflowX === 'hidden' && s.textOverflow !== 'ellipsis' && h.innerText.trim()) {
        cut++
        findings.push({ rule: 'text-cut-without-ellipsis', where: label(el), detail: `${h.scrollWidth} > ${h.clientWidth}` })
      }
    }
    return findings
  })
}

async function record(testInfo: TestInfo, name: string, findings: Finding[]) {
  await testInfo.attach(`${name}.json`, { body: JSON.stringify(findings, null, 2), contentType: 'application/json' })
}

for (const viewport of VIEWPORTS) {
  test.describe(`UI audit, ${viewport.name}`, () => {
    for (const route of ROUTES) {
      test(`${route} at ${viewport.width}`, async ({ loggedInPage }, testInfo) => {
        test.setTimeout(45_000)
        const page = loggedInPage
        await page.setViewportSize({ width: viewport.width, height: viewport.height })
        await page.goto(route)
        await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined)
        const name = `${viewport.name}${route.replace(/\//g, '-')}`
        const findings = await audit(page)
        findings.unshift({ rule: 'landed-on', where: new URL(page.url()).pathname, detail: route })
        await record(testInfo, name, findings)
        await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true })
        const broken = findings.filter((f) => HARD_RULES.has(f.rule))
        expect(broken, `${route} at ${viewport.width}: ${JSON.stringify(broken)}`).toEqual([])
      })
    }
  })
}
