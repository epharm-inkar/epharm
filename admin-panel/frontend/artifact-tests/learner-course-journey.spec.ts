// The pharmacist cabinet from sign-in to the certificate, against an in-memory copy of the mobile API
// (17.12.2026, cabinet redesign). The same walk must pass before and after any visual change: a text
// lesson waits for its reading time and a self-check, a video lesson for the watched share, a lesson
// test, a final test failed once and passed on retry, and the finished course with its certificate.
// Set LEARNER_SHOTS_DIR to keep a screenshot of every screen (before/after comparisons).
import { test, expect, type Page, type Route } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

test.use(process.env.EPHARM_USE_SYSTEM_CHROME === '1' ? { channel: 'chrome' } : {})

const TOKEN_KEY = 'epharm.learner.tokens'
const shotsDir = process.env.LEARNER_SHOTS_DIR
const video = readFileSync(path.join(import.meta.dirname, 'media', 'lesson.webm'))

const VIEWPORTS = {
  mobile: { width: 375, height: 812 },
  desktop: { width: 1440, height: 900 },
} as const

type Lesson = {
  id: string
  title: string
  kind: string
  description?: string
  content?: string
  videoUrl?: string | null
  durationMin: number
  order: number
  required: boolean
  minimumWatchPct?: number
  quizQuestions?: Array<{
    id: string
    prompt: string
    options: string[]
    correctOption?: number
    explanation?: string
  }>
  quizPassingScore?: number
  quizScore?: number | null
  quizAttempts?: number
  progressPct: number
  lastPositionSeconds: number
  completedAt: string | null
}

/** The right option of each graded question: the server keeps it, the page never sees it. */
const answerKey: Record<string, number> = {
  'q-lesson-1': 1,
  'q-lesson-2': 0,
  'q-final-1': 2,
  'q-final-2': 1,
  'q-final-3': 0,
}

function journeyCourse() {
  const lessons: Lesson[] = [
    {
      id: 'lesson-text',
      title: 'Как хранить препараты в аптеке',
      kind: 'text',
      description: 'Температура, влажность и свет: что проверять каждый день.',
      content:
        'Большинство препаратов хранят при температуре от пятнадцати до двадцати пяти градусов. Проверяйте термометр утром и вечером.',
      durationMin: 3,
      order: 1,
      required: true,
      quizQuestions: [
        {
          id: 'self-1',
          prompt: 'При какой температуре хранят большинство препаратов?',
          options: ['От 2 до 8 °C', 'От 15 до 25 °C', 'Выше 30 °C'],
          correctOption: 1,
          explanation: 'Обычные условия хранения: от 15 до 25 °C.',
        },
      ],
      progressPct: 0,
      lastPositionSeconds: 0,
      completedAt: null,
    },
    {
      id: 'lesson-video',
      title: 'Холодовая цепь: видеоурок',
      kind: 'video',
      videoUrl: '/media/lesson.webm',
      durationMin: 1,
      order: 2,
      required: true,
      minimumWatchPct: 80,
      progressPct: 0,
      lastPositionSeconds: 0,
      completedAt: null,
    },
    {
      id: 'lesson-quiz',
      title: 'Тест к видеоуроку',
      kind: 'quiz',
      durationMin: 2,
      order: 3,
      required: true,
      quizPassingScore: 50,
      quizQuestions: [
        {
          id: 'q-lesson-1',
          prompt: 'Что входит в холодовую цепь?',
          options: ['Только склад', 'Хранение и перевозка при 2–8 °C', 'Витрина в зале'],
        },
        {
          id: 'q-lesson-2',
          prompt: 'Где держать вакцины в аптеке?',
          options: ['В холодильнике', 'На полке у кассы'],
        },
      ],
      quizAttempts: 0,
      quizScore: null,
      progressPct: 0,
      lastPositionSeconds: 0,
      completedAt: null,
    },
    {
      id: 'lesson-final',
      title: 'Итоговый тест',
      kind: 'test',
      durationMin: 5,
      order: 4,
      required: true,
      quizPassingScore: 67,
      quizQuestions: [
        {
          id: 'q-final-1',
          prompt: 'Как часто проверять термометр?',
          options: ['Раз в неделю', 'Раз в месяц', 'Утром и вечером'],
        },
        {
          id: 'q-final-2',
          prompt: 'Что делать при нарушении холодовой цепи?',
          options: ['Продать быстрее', 'Отложить партию и сообщить ответственному', 'Ничего'],
        },
        {
          id: 'q-final-3',
          prompt: 'Как хранить препарат с пометкой «беречь от света»?',
          options: ['В закрытом шкафу', 'На витрине у окна'],
        },
      ],
      quizAttempts: 0,
      quizScore: null,
      progressPct: 0,
      lastPositionSeconds: 0,
      completedAt: null,
    },
  ]
  return {
    id: 'assign-journey',
    programId: 'program-storage',
    programName: 'Хранение лекарств и холодовая цепь',
    programShortDescription: 'Обязательный курс для всех фармацевтов сети: условия хранения и действия при нарушениях.',
    pharmacyName: 'Аптека Inkar №12',
    city: 'Алматы',
    status: 'not_started',
    format: 'online',
    priority: 'high',
    required: true,
    dueAt: '2026-12-31T18:00:00Z',
    progressPct: 0,
    score: null as number | null,
    startedAt: null as string | null,
    completedAt: null as string | null,
    issuesCertificate: true,
    certificate: null as null | Record<string, unknown>,
    reward: null as null | Record<string, unknown>,
    stages: [
      {
        id: 'stage-journey',
        title: 'Хранение лекарств и холодовая цепь',
        type: 'online_course',
        status: 'available',
        progressPct: 0,
        course: {
          id: 'course-storage',
          title: 'Хранение лекарств и холодовая цепь',
          description:
            'Курс о том, как принимать, хранить и отпускать препараты, которым нужны особые условия.',
          durationMin: 11,
          handoutUrl: '/media/handout.pdf',
          handoutTitle: 'Памятка по хранению',
          lessons,
        },
      },
    ],
  }
}

const finishedCourse = {
  id: 'assign-done',
  programName: 'Работа с кассой ePharm',
  pharmacyName: 'Аптека Inkar №12',
  city: 'Алматы',
  status: 'completed',
  format: 'online',
  required: false,
  progressPct: 100,
  score: 92,
  startedAt: '2026-11-02T06:00:00Z',
  completedAt: '2026-11-03T09:00:00Z',
  issuesCertificate: true,
  certificate: {
    id: 'cert-done',
    number: 'EPH-2026-00418',
    assignmentId: 'assign-done',
    programName: 'Работа с кассой ePharm',
    format: 'online',
    issuedAt: '2026-11-03T09:00:00Z',
    score: 92,
    status: 'issued',
    pdfUrl: '/media/cert.pdf',
  },
  stages: [],
}

const laterCourse = {
  id: 'assign-later',
  programName: 'Антибиотики: что спросить у покупателя',
  pharmacyName: 'Аптека Inkar №12',
  city: 'Алматы',
  status: 'not_started',
  format: 'online',
  required: false,
  priority: 'normal',
  progressPct: 0,
  stages: [
    {
      id: 'stage-later',
      title: 'Антибиотики',
      type: 'online_course',
      status: 'available',
      progressPct: 0,
      course: {
        id: 'course-later',
        title: 'Антибиотики',
        lessons: [
          { id: 'later-1', title: 'Когда нужен рецепт', kind: 'text', durationMin: 4, order: 1, progressPct: 0, content: 'Текст.' },
          { id: 'later-2', title: 'Вопросы покупателю', kind: 'text', durationMin: 4, order: 2, progressPct: 0, content: 'Текст.' },
        ],
      },
    },
  ],
}

const pharmacist = {
  id: 'pharmacist-journey',
  name: 'Айгерим Сапарова',
  phone: '+7 701 234 56 78',
  iin: '950101400123',
  pharmacyName: 'Аптека Inkar №12, пр. Абая 15',
  city: 'Алматы',
  status: 'active',
  tier: 'Silver',
  language: 'ru',
}

const earnSummary = (period: string) => ({
  period,
  from: '2026-12-01',
  earnedKzt: period === 'today' ? 1_200 : 18_450,
  bonusSales: period === 'today' ? 3 : 41,
  hintSales: 0,
  receipts: period === 'today' ? 22 : 512,
  units: period === 'today' ? 30 : 690,
  products: [
    { name: 'Нурофен Экспресс 200 мг №12', quantity: 14, sumKzt: 26_600, receipts: 12, promo: true },
    { name: 'Терафлю порошок №10', quantity: 9, sumKzt: 31_500, receipts: 9, promo: false },
  ],
  recentHintSales: [],
  recentBonusSales: [{ at: '2026-12-17T08:30:00Z', productName: 'Нурофен Экспресс 200 мг №12', bonusKzt: 150 }],
  status: {
    level: 'confident',
    title: 'Уверенный',
    message: 'Ещё немного до уровня «Профи»',
    monthEarnedKzt: 18_450,
    nextLevelKzt: 30_000,
  },
  weekPlace: 7,
})

const earnProducts = {
  items: [
    {
      productId: 'p-nurofen',
      name: 'Нурофен Экспресс 200 мг №12',
      brand: 'Reckitt',
      mnn: 'Ибупрофен',
      volume: '12 капсул',
      priceKzt: 1_900,
      imageUrl: null,
      bonusKzt: 150,
      kinds: ['substitution'],
      campaignTitle: 'Нурофен зимой',
      campaignEndsOn: '2026-12-31',
      soldWeek: 412,
      inMyPharmacy: true,
      hit: true,
    },
    {
      productId: 'p-theraflu',
      name: 'Терафлю порошок лимон №10',
      brand: 'Haleon',
      mnn: 'Парацетамол',
      volume: '10 пакетиков',
      priceKzt: 3_500,
      imageUrl: null,
      bonusKzt: 0,
      kinds: ['crosssell'],
      campaignTitle: null,
      campaignEndsOn: null,
      soldWeek: 120,
      inMyPharmacy: false,
      hit: false,
    },
  ],
  pharmacyName: 'Аптека Inkar №12',
  availabilityBasis: 'sales',
  availabilityDays: 30,
  generatedAt: '2026-12-17T06:00:00Z',
}

const leaderboard = (scope: string, period: string) => ({
  period,
  scope,
  items: [
    { place: 1, name: 'Динара К.', pharmacy: 'Аптека №4', city: 'Алматы', earnedKzt: 41_200, sales: 120, me: false },
    { place: 2, name: 'Ерлан М.', pharmacy: 'Аптека №9', city: 'Астана', earnedKzt: 35_000, sales: 98, me: false },
    { place: 7, name: 'Айгерим С.', pharmacy: 'Аптека №12', city: 'Алматы', earnedKzt: 18_450, sales: 41, me: true },
  ],
  me: { place: 7, name: 'Айгерим С.', pharmacy: 'Аптека №12', city: 'Алматы', earnedKzt: 18_450, sales: 41, me: true },
  participants: 240,
})

const recommendations = {
  items: [
    {
      campaign: { id: 'camp-1', title: 'Нурофен зимой', dateStart: '2026-12-01', dateEnd: '2026-12-31' },
      type: 'substitution',
      trigger: { kind: 'product', value: 'p-ibuprofen', label: 'Ибупрофен 200 мг №10' },
      triggerProducts: [],
      offers: [
        {
          ruleId: 'rule-1',
          bonusKzt: 150,
          script: 'Нурофен Экспресс действует быстрее: капсула с жидким ибупрофеном.',
          advantages: ['Начинает действовать через 15 минут'],
          product: {
            id: 'p-nurofen',
            name: 'Нурофен Экспресс 200 мг №12',
            brand: 'Reckitt',
            mnn: 'Ибупрофен',
            volume: '12 капсул',
            barcodes: [],
            ipartId: null,
            catalogPriceKzt: 1_900,
            catalogUpdatedAt: '2026-12-01T00:00:00Z',
          },
        },
      ],
    },
  ],
  page: 0,
  size: 20,
  total: 1,
  currency: 'KZT',
}

type Assignment = ReturnType<typeof journeyCourse>

class LearnerServer {
  journey: Assignment = journeyCourse()
  writes: string[] = []
  unexpected: string[] = []

  lessons() {
    return this.journey.stages[0].course.lessons
  }

  recompute() {
    const lessons = this.lessons()
    const done = lessons.filter((lesson) => lesson.completedAt).length
    const pct = Math.round((done / lessons.length) * 100)
    const stage = this.journey.stages[0]
    stage.progressPct = pct
    this.journey.progressPct = pct
    if (done === lessons.length && !this.journey.completedAt) {
      const final = lessons.find((lesson) => lesson.kind === 'test')
      stage.status = 'completed'
      this.journey.status = 'completed'
      this.journey.completedAt = '2026-12-17T10:00:00Z'
      this.journey.score = final?.quizScore ?? 100
      this.journey.certificate = {
        id: 'cert-journey',
        number: 'EPH-2026-00731',
        assignmentId: this.journey.id,
        programName: this.journey.programName,
        format: 'online',
        issuedAt: '2026-12-17T10:00:00Z',
        score: this.journey.score,
        status: 'issued',
        pdfUrl: '/media/cert.pdf',
      }
      this.journey.reward = { id: 'reward-1', amount: 2_000, reason: 'Курс', status: 'issued' }
    } else if (done > 0 || this.journey.startedAt) {
      this.journey.status = 'in_progress'
      stage.status = 'in_progress'
    }
  }

  overview() {
    const assignments = [this.journey, laterCourse, finishedCourse]
    return {
      total: assignments.length,
      inProgress: assignments.filter((item) => item.status === 'in_progress').length,
      completed: assignments.filter((item) => item.status === 'completed').length,
      overdue: 0,
      assignments,
      certificates: [finishedCourse.certificate, this.journey.certificate].filter(Boolean),
      notifications: [],
      upcomingEvents: [],
    }
  }

  grade(lesson: Lesson, answers: Record<string, number>) {
    const questions = lesson.quizQuestions ?? []
    const correct = questions.filter((question) => answers[question.id] === answerKey[question.id]).length
    const score = Math.round((correct / questions.length) * 100)
    const passed = score >= (lesson.quizPassingScore ?? 80)
    lesson.quizAttempts = (lesson.quizAttempts ?? 0) + 1
    lesson.quizScore = Math.max(lesson.quizScore ?? 0, score)
    if (passed) {
      lesson.progressPct = 100
      lesson.completedAt = '2026-12-17T09:30:00Z'
    }
    this.recompute()
    return {
      score,
      passed,
      correctAnswers: correct,
      totalQuestions: questions.length,
      attempt: lesson.quizAttempts,
      assignment: this.journey,
      weakLessonIds: passed ? [] : ['lesson-text'],
    }
  }

  async handle(route: Route) {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    const p = url.pathname
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, json: body, headers: { 'Cache-Control': 'no-store' } })

    if (p === '/media/lesson.webm') return route.fulfill({ status: 200, body: video, contentType: 'video/webm' })
    if (p.startsWith('/media/')) return route.fulfill({ status: 200, body: '%PDF-1.4\n%%EOF', contentType: 'application/pdf' })
    if (!p.startsWith('/api/')) return route.continue()
    if (p === '/api/mobile/me/cabinet-events') return route.fulfill({ status: 204 })
    if (method !== 'GET') this.writes.push(`${method} ${p}`)

    if (method === 'POST' && p === '/api/mobile/auth/login') {
      const body = request.postDataJSON()
      if (body.password !== 'Synthetic-2026') return json({ message: 'Неверный ИИН или пароль', code: 'BAD_CREDENTIALS' }, 401)
      return json({ tokens: { accessToken: 'journey-access', refreshToken: 'journey-refresh' }, pharmacist })
    }
    if (method === 'POST' && p === '/api/mobile/auth/logout') return route.fulfill({ status: 204 })
    if (method === 'GET' && p === '/api/mobile/auth/me') return json(pharmacist)
    if (method === 'PUT' && p === '/api/mobile/me/language') return json({ language: request.postDataJSON().language })
    if (method === 'GET' && p === '/api/mobile/me/balance') return json({ balanceKzt: 12_450, currency: 'KZT' })
    if (method === 'GET' && p === '/api/mobile/me/recommendations') return json(recommendations)
    if (method === 'GET' && p === '/api/mobile/me/top-products') {
      return json({
        days: 30,
        items: [{ productId: 'p-ibuprofen', name: 'Ибупрофен 200 мг №10', receipts: 37, offers: [{ ruleId: 'rule-1', type: 'substitution', product: recommendations.items[0].offers[0].product, script: 'Предложите Нурофен Экспресс.' }] }],
      })
    }
    if (method === 'GET' && p === '/api/mobile/me/identity') {
      return json({ name: pharmacist.name, nameSource: 'standardn', iinSource: 'standardn', nameIncomplete: false, canPropose: false, claim: null })
    }
    if (method === 'GET' && p === '/api/mobile/me/earn/summary') return json(earnSummary(url.searchParams.get('period') ?? 'today'))
    if (method === 'GET' && p === '/api/mobile/me/earn/products') return json(earnProducts)
    if (method === 'GET' && p === '/api/mobile/me/earn/leaderboard') {
      return json(leaderboard(url.searchParams.get('scope') ?? 'pharmacists', url.searchParams.get('period') ?? 'week'))
    }
    if (method === 'GET' && p === '/api/mobile/training') return json(this.overview())

    const assignment = p.match(/^\/api\/mobile\/training\/assignments\/([^/]+)(.*)$/)
    if (assignment) {
      const [, id, rest] = assignment
      const target = id === this.journey.id ? this.journey : [laterCourse, finishedCourse].find((item) => item.id === id)
      if (!target) return json({ message: 'Не найдено' }, 404)
      if (method === 'GET' && rest === '') return json(target)
      if (target !== this.journey) return json(target)
      if (method === 'POST' && rest === '/start') {
        this.journey.startedAt = '2026-12-17T09:00:00Z'
        this.recompute()
        return json(this.journey)
      }
      const lessonMatch = rest.match(/^\/stages\/[^/]+\/lessons\/([^/]+)(\/quiz)?$/)
      if (lessonMatch) {
        const lesson = this.lessons().find((item) => item.id === lessonMatch[1])
        if (!lesson) return json({ message: 'Урок не найден' }, 404)
        if (method === 'POST' && lessonMatch[2]) return json(this.grade(lesson, request.postDataJSON().answers))
        if (method === 'PATCH') {
          const body = request.postDataJSON()
          const threshold = lesson.kind === 'video' ? (lesson.minimumWatchPct ?? 80) : 100
          lesson.progressPct = Math.max(lesson.progressPct, body.progressPct)
          lesson.lastPositionSeconds = Math.max(lesson.lastPositionSeconds, body.positionSeconds ?? 0)
          if (lesson.progressPct >= threshold && !lesson.completedAt) lesson.completedAt = '2026-12-17T09:15:00Z'
          this.recompute()
          return json(this.journey)
        }
      }
    }
    this.unexpected.push(`${method} ${p}${url.search}`)
    return json({ message: 'Нет в тестовом API' }, 404)
  }
}

async function setUp(page: Page, baseURL: string | undefined, signedIn: boolean) {
  const server = new LearnerServer()
  const problems: string[] = []
  const origin = new URL(baseURL!).origin
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`)
  })
  await page.addInitScript(
    ({ key, tokens }) => {
      localStorage.removeItem('epharm.auth.user')
      localStorage.removeItem('epharm.auth.tokens')
      localStorage.removeItem('epharm.learner.install.dismissed')
      if (tokens) localStorage.setItem(key, JSON.stringify(tokens))
      else localStorage.removeItem(key)
    },
    { key: TOKEN_KEY, tokens: signedIn ? { accessToken: 'journey-access', refreshToken: 'journey-refresh' } : null },
  )
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== origin) {
      server.unexpected.push(`external ${url.href}`)
      return route.abort()
    }
    return server.handle(route)
  })
  return { server, problems }
}

async function shot(page: Page, viewport: string, name: string) {
  if (!shotsDir) return
  mkdirSync(shotsDir, { recursive: true })
  await page.waitForTimeout(250)
  await page.screenshot({ path: path.join(shotsDir, `${viewport}-${name}.png`), fullPage: true })
}

async function expectNoHorizontalOverflow(page: Page) {
  const layout = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }))
  expect(layout.content).toBeLessThanOrEqual(layout.viewport + 1)
}

async function answerQuiz(page: Page, picks: Record<string, string>) {
  for (;;) {
    const group = page.getByRole('radiogroup')
    await expect(group).toBeVisible()
    const prompt = (await group.getAttribute('aria-label')) ?? ''
    const answer = picks[prompt]
    expect(answer, `answer for «${prompt}»`).toBeTruthy()
    await group.getByRole('radio', { name: new RegExp(answer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).click()
    const toReview = page.getByRole('button', { name: /К отправке/ })
    if (await toReview.isVisible()) {
      await toReview.click()
      return
    }
    await page.getByRole('button', { name: /^Дальше/ }).click()
  }
}

for (const [viewport, size] of Object.entries(VIEWPORTS)) {
  test.describe(`pharmacist cabinet, ${viewport}`, () => {
    test.use({ viewport: size })

    test('signs in and passes a whole course to the certificate', async ({ page, baseURL }) => {
      test.setTimeout(150_000)
      const { server, problems } = await setUp(page, baseURL, false)

      await page.goto('/learn')
      await expect(page.getByRole('heading', { name: 'Вход для фармацевта' })).toBeVisible()
      await shot(page, viewport, '01-login')
      await page.getByLabel('ИИН или номер телефона').fill('950101400123')
      await page.locator('input[autocomplete="current-password"]').fill('wrong-pass')
      await page.getByRole('button', { name: 'Войти' }).click()
      await expect(page.getByRole('alert')).toContainText('Неверный ИИН или пароль')
      await shot(page, viewport, '02-login-error')
      // The browser logs the refused sign-in (401) it was asked to make; nothing after it may fail.
      problems.splice(0)
      await page.locator('input[autocomplete="current-password"]').fill('Synthetic-2026')
      await page.getByRole('button', { name: 'Войти' }).click()

      // Home: balance and the current course.
      await expect(page.getByRole('heading', { level: 1, name: pharmacist.name })).toBeVisible()
      await expect(page.getByText('12 450 ₸').first()).toBeVisible()
      await expect(page.getByRole('button', { name: 'Хранение лекарств и холодовая цепь' })).toBeVisible()
      await expectNoHorizontalOverflow(page)
      await shot(page, viewport, '03-home')

      // The course page.
      await page.getByRole('button', { name: 'Хранение лекарств и холодовая цепь' }).click()
      await expect(page).toHaveURL(/\/learn\/course\/assign-journey$/)
      await expect(page.getByRole('heading', { level: 1, name: 'Хранение лекарств и холодовая цепь' })).toBeVisible()
      await expect(page.getByRole('link', { name: /Памятка по хранению/ })).toBeVisible()
      await expect(page.getByText('0 из 3 уроков').first()).toBeVisible()
      await expectNoHorizontalOverflow(page)
      await shot(page, viewport, '04-course')
      await page.getByRole('button', { name: /^Начать курс/ }).click()

      // Lesson 1: text with a reading pause, then a self-check.
      await expect(page).toHaveURL(/lesson\/lesson-text$/)
      await expect(page.getByRole('heading', { level: 1, name: 'Как хранить препараты в аптеке' })).toBeVisible()
      await expect(page.getByRole('button', { name: /Дочитайте урок/ })).toBeDisabled()
      await expect(page.getByText(/Читайте ещё \d+ с/).first()).toBeVisible()
      await shot(page, viewport, '05-lesson-text-reading')
      await page.getByRole('button', { name: /К самопроверке/ }).click({ timeout: 15_000 })
      const selfCheck = page.getByRole('region', { name: 'Проверьте себя' })
      await expect(selfCheck).toBeVisible()
      await selfCheck.getByRole('radio', { name: /От 2 до 8/ }).click()
      await selfCheck.getByRole('button', { name: 'Проверить' }).click()
      await expect(selfCheck.getByText('Не совсем')).toBeVisible()
      await shot(page, viewport, '06-self-check-wrong')
      await selfCheck.getByRole('button', { name: 'Понятно' }).click()
      await selfCheck.getByRole('radio', { name: /От 15 до 25/ }).click()
      await selfCheck.getByRole('button', { name: 'Проверить' }).click()
      await expect(selfCheck.getByText('Верно!')).toBeVisible()
      await selfCheck.getByRole('button', { name: 'Дальше' }).click()
      await expect(page.getByText('Все ответы верные')).toBeVisible()
      await page.getByRole('button', { name: /Урок изучен, дальше|Следующий урок/ }).click()

      // Lesson 2: the video must be watched.
      await expect(page).toHaveURL(/lesson\/lesson-video$/)
      await expect(page.getByRole('button', { name: /Досмотрите видео/ })).toBeDisabled()
      await shot(page, viewport, '07-lesson-video')
      await page.locator('video').evaluate(async (element: HTMLVideoElement) => {
        element.muted = true
        await element.play()
      })
      await expect(page.getByRole('button', { name: /Урок изучен, дальше|Следующий урок/ })).toBeEnabled({ timeout: 20_000 })
      await page.getByRole('button', { name: /Урок изучен, дальше|Следующий урок/ }).click()

      // Lesson 3: the lesson's own test.
      await expect(page).toHaveURL(/lesson\/lesson-quiz$/)
      await expect(page.getByText('Тест урока').first()).toBeVisible()
      await shot(page, viewport, '08-lesson-test-intro')
      await page.getByRole('button', { name: /Начать тест/ }).click()
      await shot(page, viewport, '09-lesson-test-question')
      await answerQuiz(page, {
        'Что входит в холодовую цепь?': 'Хранение и перевозка',
        'Где держать вакцины в аптеке?': 'В холодильнике',
      })
      await expect(page.getByText('Проверьте ответы')).toBeVisible()
      await page.getByRole('button', { name: /Отправить ответы/ }).click()
      await expect(page.getByText('Тест пройден!')).toBeVisible()
      await page.getByRole('button', { name: /Следующий урок/ }).click()

      // Lesson 4: the final test, failed first.
      await expect(page).toHaveURL(/lesson\/lesson-final$/)
      await expect(page.getByText('Итоговый тест').first()).toBeVisible()
      await page.getByRole('button', { name: /Начать тест/ }).click()
      await answerQuiz(page, {
        'Как часто проверять термометр?': 'Раз в неделю',
        'Что делать при нарушении холодовой цепи?': 'Ничего',
        'Как хранить препарат с пометкой «беречь от света»?': 'В закрытом шкафу',
      })
      await shot(page, viewport, '10-final-test-review')
      await page.getByRole('button', { name: /Отправить ответы/ }).click()
      await expect(page.getByText('Пока не получилось')).toBeVisible()
      await expect(page.getByRole('button', { name: /Как хранить препараты в аптеке/ })).toBeVisible()
      await shot(page, viewport, '11-final-test-failed')
      await page.getByRole('button', { name: /Пройти тест снова/ }).click()
      await page.getByRole('button', { name: /Начать тест/ }).click()
      await answerQuiz(page, {
        'Как часто проверять термометр?': 'Утром и вечером',
        'Что делать при нарушении холодовой цепи?': 'Отложить партию',
        'Как хранить препарат с пометкой «беречь от света»?': 'В закрытом шкафу',
      })
      await page.getByRole('button', { name: /Отправить ответы/ }).click()
      await expect(page.getByText('Тест пройден!')).toBeVisible()
      await shot(page, viewport, '12-final-test-passed')
      await page.getByRole('button', { name: /Завершить курс/ }).click()

      // The finished course with its certificate and reward.
      await expect(page).toHaveURL(/\/learn\/course\/assign-journey$/)
      await expect(page.getByText('Программа завершена')).toBeVisible()
      await expect(page.getByText('Начислено 2 000 ₸')).toBeVisible()
      await expect(page.getByRole('link', { name: /Открыть сертификат/ })).toHaveAttribute('href', '/media/cert.pdf')
      await expectNoHorizontalOverflow(page)
      await shot(page, viewport, '13-course-completed')

      // The certificate is listed.
      await page.getByRole('button', { name: /^Обучение$/ }).first().click()
      await page.getByRole('button', { name: /^Сертификаты$/ }).click()
      await expect(page.getByText('EPH-2026-00731')).toBeVisible()
      await shot(page, viewport, '14-certificates')

      expect(server.writes).toEqual(
        expect.arrayContaining([
          'POST /api/mobile/auth/login',
          'POST /api/mobile/training/assignments/assign-journey/start',
          'PATCH /api/mobile/training/assignments/assign-journey/stages/stage-journey/lessons/lesson-text',
          'PATCH /api/mobile/training/assignments/assign-journey/stages/stage-journey/lessons/lesson-video',
          'POST /api/mobile/training/assignments/assign-journey/stages/stage-journey/lessons/lesson-quiz/quiz',
          'POST /api/mobile/training/assignments/assign-journey/stages/stage-journey/lessons/lesson-final/quiz',
        ]),
      )
      expect(server.lessons().every((lesson) => lesson.completedAt)).toBe(true)
      expect(server.unexpected).toEqual([])
      expect(problems).toEqual([])
    })

    test('every cabinet section opens without errors', async ({ page, baseURL }) => {
      test.setTimeout(90_000)
      const { server, problems } = await setUp(page, baseURL, true)

      await page.goto('/learn')
      await expect(page.getByRole('heading', { level: 1, name: pharmacist.name })).toBeVisible()
      await expect(page.getByText('12 450 ₸').first()).toBeVisible()

      await page.getByRole('button', { name: /^Обучение$/ }).first().click()
      await expect(page).toHaveURL(/\/learn\/training$/)
      await expect(page.getByRole('heading', { name: 'Все доступные курсы' })).toBeVisible()
      await expectNoHorizontalOverflow(page)
      await shot(page, viewport, '20-training')
      await page.getByRole('button', { name: /История обучения/ }).click()
      await expect(page.getByRole('button', { name: 'Работа с кассой ePharm' })).toBeVisible()
      await expect(page.getByRole('link', { name: /Скачать сертификат/ })).toBeVisible()
      await shot(page, viewport, '21-training-history')

      await page.getByRole('button', { name: /^Бонусы$/ }).first().click()
      await expect(page).toHaveURL(/\/learn\/earn$/)
      await expect(page.getByText('Нурофен Экспресс 200 мг №12').first()).toBeVisible()
      await expectNoHorizontalOverflow(page)
      await shot(page, viewport, '22-earn')

      await page.getByRole('button', { name: /^Сертификаты$/ }).click()
      await expect(page.getByText('EPH-2026-00418')).toBeVisible()
      await shot(page, viewport, '23-certificates')

      await page.getByRole('button', { name: /^Профиль$/ }).click()
      await expect(page.getByText('Данные фармацевта')).toBeVisible()
      await expect(page.getByText('950101400123')).toBeVisible()
      await expect(page.getByTestId('learner-payouts-notice')).toBeVisible()
      await expectNoHorizontalOverflow(page)
      await shot(page, viewport, '24-profile')

      await page.goto('/learn/recommendations')
      await expect(page.getByRole('heading', { name: /Что предлагать покупателю/ })).toBeVisible()
      await expect(page.getByText('Ибупрофен 200 мг №10').first()).toBeVisible()
      await shot(page, viewport, '25-recommendations')

      await page.goto('/learn/course/assign-later')
      await expect(page.getByRole('heading', { level: 1, name: 'Антибиотики: что спросить у покупателя' })).toBeVisible()
      await shot(page, viewport, '26-course-not-started')

      // Signing out returns to the sign-in form and forgets the session.
      await page.goto('/learn/profile')
      await page.getByRole('button', { name: /Выйти из профиля/ }).click()
      await expect(page.getByRole('heading', { name: 'Вход для фармацевта' })).toBeVisible()
      expect(await page.evaluate((key) => localStorage.getItem(key), TOKEN_KEY)).toBeNull()

      expect(server.unexpected).toEqual([])
      expect(problems).toEqual([])
    })
  })
}
