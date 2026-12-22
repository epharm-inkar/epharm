import { expect, test, type Page, type Route } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import path from 'node:path'

/*
 * The HQ admin's main screens on the built app, against an in-memory API (17.12.2026, admin redesign).
 *
 * Walks sign-in (a wrong then a right password) and the main sections from the sidebar at 1440×900 and
 * 375×812. Every section must open without a console error, a page error, a section error banner or a
 * horizontal scroll of the whole page. With LEARNER_SHOTS_DIR set it saves a screenshot of every step,
 * which is how the redesign's before/after pairs were made.
 */

test.use(process.env.EPHARM_USE_SYSTEM_CHROME === '1' ? { channel: 'chrome' } : {})

const SHOTS_DIR = process.env.LEARNER_SHOTS_DIR
const NOW = '2026-12-16T09:30:00Z'

const user = {
  id: 'hq-user',
  email: 'hq@example.invalid',
  name: 'Дана Ержанова',
  role: 'HQ_HEAD',
  company: 'Инкар',
}
const tokens = {
  accessToken: 'synthetic-access',
  refreshToken: 'synthetic-refresh',
  accessTokenExpiresAt: '2099-01-01T00:00:00Z',
  refreshTokenExpiresAt: '2099-01-02T00:00:00Z',
}

const chains = [{ id: 'chain-inkar', name: 'Инкар', pharmacies: 3, active: true }]

const pharmacies = [
  [
    'ph-1',
    'Аптека Инкар №12',
    'Алматы',
    'Медеуский',
    'пр. Абая 15',
    'A',
    6,
    4210,
    18_420_000,
    12.4,
    318,
    2,
    2,
    2,
  ],
  [
    'ph-2',
    'Аптека Инкар №7',
    'Астана',
    'Есиль',
    'ул. Кенесары 40',
    'B',
    4,
    2930,
    11_870_500,
    6.1,
    141,
    1,
    1,
    1,
  ],
  [
    'ph-3',
    'Аптека Инкар №31',
    'Шымкент',
    'Абайский',
    'ул. Байтурсынова 8',
    'C',
    3,
    1504,
    5_310_000,
    -1.8,
    52,
    1,
    0,
    1,
  ],
].map(
  ([
    id,
    name,
    city,
    district,
    addr,
    group,
    staff,
    receipts,
    gmv,
    lift,
    accepted,
    reg,
    online,
    inv,
  ]) => ({
    id,
    name,
    chainId: 'chain-inkar',
    chainName: 'Инкар',
    city,
    district,
    addr,
    group,
    pharmacists: staff,
    receipts30d: receipts,
    gmv30d: gmv,
    liftPct: lift,
    rulesAccepted: accepted,
    active: true,
    createdAt: '2026-03-01T00:00:00Z',
    updatedAt: NOW,
    registeredDeviceCount: reg,
    onlineDeviceCount: online,
    deviceCountsObservedAt: NOW,
    deviceOnlineWindowSeconds: 600,
    inventoryDeviceCount: inv,
    inventorySource: 'AnyDesk',
    inventoryUpdatedAt: NOW,
  }),
)

const pharmacists = [
  [
    'pm-1',
    'Айгерим Сапарова',
    'ph-1',
    'Аптека Инкар №12',
    'Алматы',
    'Gold',
    'active',
    412,
    2_840_000,
    96,
    18_400,
    6_200,
    3,
    4,
  ],
  [
    'pm-2',
    'Ерлан Тулегенов',
    'ph-2',
    'Аптека Инкар №7',
    'Астана',
    'Silver',
    'active',
    288,
    1_930_500,
    51,
    9_100,
    2_450,
    2,
    4,
  ],
  [
    'pm-3',
    'Мадина Ахметова',
    'ph-3',
    'Аптека Инкар №31',
    'Шымкент',
    'Bronze',
    'pending',
    0,
    0,
    0,
    0,
    0,
    0,
    2,
  ],
].map(
  ([
    id,
    name,
    pharmacyId,
    pharmacyName,
    city,
    tier,
    status,
    receipts,
    sales,
    accepted,
    earned,
    balance,
    done,
    total,
  ]) => ({
    id,
    name,
    iin: '950101400123',
    phone: '+77011234567',
    pharmacyId,
    pharmacyName,
    city,
    tier,
    receipts30d: receipts,
    sales30d: sales,
    rulesAccepted30d: accepted,
    earned30d: earned,
    balance,
    coursesDone: done,
    coursesTotal: total,
    status,
    hasPassword: status === 'active',
    joinedAt: '2026-04-10T00:00:00Z',
    createdAt: '2026-04-10T00:00:00Z',
    updatedAt: NOW,
    lastActiveAt: status === 'active' ? NOW : null,
    atTillNow: id === 'pm-1',
    lastTillSeenAt: status === 'active' ? NOW : null,
    standardNIinMatchStatus: 'MATCH',
    iinSource: 'standardn',
    nameSource: 'standardn',
  }),
)

function promo(
  id: string,
  title: string,
  status: string,
  brand: string,
  bonus: number,
  spent: number,
) {
  return {
    id,
    title,
    status,
    brand,
    period: 'Декабрь 2026',
    pharmacies: 3,
    budget: 500_000,
    budgetUnlimited: false,
    spent,
    kpi: '',
    cover: '#B95336',
    medusaProductId: `prod-${id}`,
    productName: title,
    productImage: null,
    barcode: '4601164003157',
    barcodes: ['4601164003157'],
    ipartId: null,
    overrideImage: null,
    overrideDescription: null,
    overrideCharacteristics: null,
    price: 2_450,
    pharmacistBonus: bonus,
    dateStart: '2026-12-01',
    dateEnd: '2026-12-31',
    tiers: [],
    createdBy: 'hq-user',
    createdAt: '2026-11-25T00:00:00Z',
    updatedAt: NOW,
  }
}

const promos = [
  promo('promo-1', 'Нурофен Экспресс 200 мг №12', 'active', 'Reckitt', 150, 126_300),
  promo('promo-2', 'Аква Марис спрей 30 мл', 'active', 'Jadran', 120, 48_600),
  promo('promo-3', 'Супрадин Кидс №30', 'draft', 'Bayer', 200, 0),
]

const payouts = [
  ['batch-12', '2026-11', 'pending', 9, 64_250, 412],
  ['batch-11', '2026-10', 'paid', 8, 58_900, 377],
].map(([id, period, status, staff, amount, items]) => ({
  id,
  period,
  status,
  pharmacists: staff,
  amount,
  items,
  reviewerId: status === 'paid' ? 'hq-user' : null,
  reviewerName: status === 'paid' ? 'Дана Ержанова' : null,
  approvedAt: status === 'paid' ? '2026-11-05T10:00:00Z' : null,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: NOW,
}))

const dashboardSummary = {
  impressions: 18_240,
  accepts: 2_310,
  convRate: 12.7,
  activeRules: 14,
  totalRules: 18,
  paidOut: 123_150,
  pendingPayout: 64_250,
  pilotPharmacies: 3,
  avgLiftPct: 6.4,
  topRules: [],
  topPharmacies: [],
  topProducts: [],
  from: '2026-12-01',
  to: '2026-12-16',
  soldUnder2m: 1_480,
  revenue: 5_664_000,
  pharmacies: 3,
  medianSecondsToSale: 74,
  daily: [],
  promo: null,
}

/** Responses by exact path for GET requests. Anything else is answered empty and listed for the report. */
const GET: Record<string, unknown> = {
  '/api/admin/auth/me': user,
  '/api/admin/access/me': {
    managed: false,
    version: null,
    grants: [],
    roleCeiling: 'HQ_HEAD',
    canViewAccounts: true,
    canManageAccounts: true,
    canViewMerchInventory: true,
  },
  '/api/admin/dashboard/summary': dashboardSummary,
  '/api/admin/dashboard/recommendations': {
    windowDays: 7,
    shown: 18_240,
    converted: 2_310,
    convRate: 12.7,
    convertedUnder2m: 1_480,
    avgSecondsToSale: 96,
    medianSecondsToSale: 74,
    attributedRevenue: 5_664_000,
    buckets: [],
    log: [],
    page: 0,
    pageSize: 20,
    totalElements: 0,
    totalPages: 0,
  },
  '/api/admin/dashboard/standardn-tills': {
    day: '2026-12-15',
    tills: 12,
    coveredTills: 11,
    without: [],
  },
  '/api/admin/pharmacies/chains': chains,
  '/api/admin/pharmacies': pharmacies,
  '/api/admin/pharmacists': pharmacists,
  '/api/admin/promo': promos,
  '/api/admin/payouts': payouts,
  '/api/admin/payouts/batch-12/items': [],
  '/api/admin/dashboard/cabinet': {
    people: 0,
    visits: 0,
    activePharmacists: 3,
    daily: [],
    sections: [],
    sources: [],
    devices: [],
    errors: [],
  },
  '/api/admin/dashboard/tills': {
    onlineNow: 3,
    pharmaciesNow: 2,
    activePharmacies: 3,
    daily: ['2026-12-13', '2026-12-14', '2026-12-15'].map((date, index) => ({
      date,
      tills: 10 + index,
      pharmacies: 3,
      activePharmacies: 3,
      exact: true,
    })),
  },
  '/api/admin/dashboard/standardn-coverage': [],
  '/api/admin/dashboard/substitutions': {
    shown: 0,
    done: 0,
    amount: 0,
    cells: [],
    sellers: [],
    pharmacies: [],
  },
  '/api/admin/pharmacists/coverage': {
    date: '2026-12-16',
    total: 13,
    fromStandardN: 13,
    registered: 9,
    active7d: 8,
    sellers7d: 7,
    cabinet7d: 5,
    coveragePct: 61.5,
    daily: ['2026-12-14', '2026-12-15', '2026-12-16'].map((date, index) => ({
      date,
      total: 13,
      active7d: 7 + index,
      sellers7d: 6 + index,
      coveragePct: 53.8 + index * 4,
      joined: index,
      active1d: 4 + index,
      coverage1dPct: 30.8 + index * 7,
    })),
    generatedAt: NOW,
    activeToday: 6,
    coverageTodayPct: 46.2,
  },
  '/api/admin/training/preferences': [],
  '/api/admin/posm/identity-claims': [],
  '/api/admin/training/dashboard': {
    activePrograms: 2,
    totalAssignments: 26,
    notStarted: 6,
    inProgress: 8,
    completed: 12,
    overdue: 2,
    completionRatePct: 46,
    averageScore: 87,
    certificates: 12,
    rewardsIssued: 36_000,
    attendanceConfirmed: 0,
    noShows: 0,
    byFormat: {},
    capabilities: {
      canManagePrograms: true,
      canManageAssignments: true,
      canManageEvents: true,
      canMarkAttendance: true,
      canAdjustRewards: true,
      canRecordResults: true,
      canManagePreferences: true,
      canExport: true,
      regionalScope: [],
    },
  },
}

for (const item of promos) {
  GET[`/api/admin/storefront/products/${item.medusaProductId}`] = {
    id: item.medusaProductId,
    name: item.productName,
    brand: item.brand,
    mnn: null,
    rxOtc: 'OTC',
    price: item.price,
    currency: 'KZT',
    imageUrl: null,
    barcode: item.barcode,
    ipartId: null,
    category: null,
    description: null,
    images: [],
    keyFacts: [],
  }
}

interface Harness {
  problems: string[]
  unknown: Set<string>
}

async function json(route: Route, body: unknown, status = 200) {
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}

async function setUp(page: Page, baseURL: string, signedIn: boolean): Promise<Harness> {
  const harness: Harness = { problems: [], unknown: new Set() }
  const origin = new URL(baseURL).origin
  page.on('pageerror', (error) => harness.problems.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') harness.problems.push(`console: ${message.text()}`)
  })
  if (signedIn) {
    await page.addInitScript(
      ({ user, tokens }) => {
        localStorage.setItem('epharm.auth.user', JSON.stringify(user))
        localStorage.setItem('epharm.auth.tokens', JSON.stringify(tokens))
      },
      { user, tokens },
    )
  }
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) return route.abort('blockedbyclient')
    if (!url.pathname.startsWith('/api/')) return route.continue()
    const method = request.method()
    if (method === 'POST' && url.pathname === '/api/admin/auth/login') {
      const body = request.postDataJSON() as { password?: string }
      if (body.password !== 'Synthetic-2026')
        return json(
          route,
          { code: 'INVALID_CREDENTIALS', message: 'Неверный email или пароль' },
          401,
        )
      return json(route, { user, tokens })
    }
    if (method === 'GET' && url.pathname in GET) return json(route, GET[url.pathname])
    harness.unknown.add(`${method} ${url.pathname}`)
    return json(route, method === 'GET' ? [] : {})
  })
  return harness
}

async function shot(page: Page, name: string) {
  if (!SHOTS_DIR) return
  mkdirSync(SHOTS_DIR, { recursive: true })
  await page.waitForTimeout(250)
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`), fullPage: true })
}

async function expectSettled(page: Page) {
  await expect(page.locator('.animate-spin, .animate-pulse')).toHaveCount(0, { timeout: 10_000 })
  const size = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
  }))
  expect(size.document, 'the whole page must not scroll sideways').toBeLessThanOrEqual(
    size.viewport + 1,
  )
}

const SECTIONS = [
  { path: '/dashboard', name: '10-dashboard', heading: /Аналитика|Дашборд|Обзор/ },
  { path: '/promo', name: '11-promo', heading: /Промо/ },
  { path: '/finance', name: '14-finance', heading: /Выплаты|Финансы/ },
] as const

for (const viewport of [
  { label: 'desktop', width: 1440, height: 900 },
  { label: 'mobile', width: 375, height: 812 },
]) {
  test.describe(`HQ admin, ${viewport.label}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } })

    test('signs in after a wrong password', async ({ page, baseURL }) => {
      const harness = await setUp(page, baseURL!, false)
      await page.goto('/login')
      await shot(page, `${viewport.label}-01-login`)
      await page.getByLabel(/Email/i).fill(user.email)
      await page.getByLabel('Пароль', { exact: true }).fill('wrong-password')
      await page.getByRole('button', { name: /^Войти$/ }).click()
      await expect(page.getByRole('alert').first()).toContainText(/Неверн/)
      await shot(page, `${viewport.label}-02-login-error`)
      harness.problems.splice(0)
      await page.getByLabel('Пароль', { exact: true }).fill('Synthetic-2026')
      await page.getByRole('button', { name: /^Войти$/ }).click()
      await expect(page).toHaveURL(/\/dashboard$/)
      await expectSettled(page)
      expect(harness.problems).toEqual([])
    })

    for (const section of SECTIONS) {
      test(`opens ${section.path}`, async ({ page, baseURL }) => {
        const harness = await setUp(page, baseURL!, true)
        try {
          await page.goto(section.path)
          await expect(
            page.getByRole('heading', { level: 1, name: section.heading }).first(),
          ).toBeVisible()
          await expectSettled(page)
          await expect(page.getByText(/Раздел не загрузился|Что-то пошло не так/)).toHaveCount(0)
          await shot(page, `${viewport.label}-${section.name}`)
          expect(harness.problems).toEqual([])
        } finally {
          // Requests this file has no answer for (answered empty): listed in the report, not failed on.
          test.info().annotations.push({
            type: 'unanswered-api',
            description: [...harness.unknown].join(', ') || 'none',
          })
        }
      })
    }
  })
}
