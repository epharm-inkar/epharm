// Тесты DashboardPage — KPI из real API, топ-списки, loading/error.

import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ToastHost } from '@/ui'
import { useUiStore } from '@/app/store'
import { formatKzt } from '@/mocks/fixtures'
import type {
  DashboardSummaryDto,
  PharmacistCoverageDto,
  RecommendationAnalyticsDto,
} from '@/lib/api-types'
import DashboardPage from './DashboardPage'
import { addDays, almatyToday } from './analyticsPeriod'

const dashHooks = vi.hoisted(() => ({
  useDashboardSummary: vi.fn(),
  useRecommendationAnalytics: vi.fn(),
  useTillPresence: vi.fn(),
  useSubstitutionSellers: vi.fn(),
  useStandardNCoverage: vi.fn(() => ({ data: [] })),
  useStandardNTills: vi.fn(() => ({ data: undefined, isError: false })),
}))

vi.mock('@/lib/queries/dashboard', () => dashHooks)

// The first block of the page reads the same coverage query as the pharmacists «Покрытие» tab.
const coverageHook = vi.hoisted(() => ({ usePharmacistCoverage: vi.fn() }))
vi.mock('@/lib/queries/pharmacists', () => coverageHook)

function mkCoverage(): PharmacistCoverageDto {
  const row = (date: string) => ({
    date,
    total: 2000,
    active7d: 600,
    sellers7d: 300,
    coveragePct: 30,
    joined: 0,
    active1d: 150,
    coverage1dPct: 7.5,
  })
  return {
    date: '2026-06-27',
    total: 2000,
    fromStandardN: 1990,
    registered: 10,
    active7d: 600,
    sellers7d: 300,
    cabinet7d: 20,
    coveragePct: 30,
    daily: [row('2026-06-26'), row('2026-06-27')],
    generatedAt: '2026-06-27T09:00:00Z',
    activeToday: 150,
    coverageTodayPct: 7.5,
  }
}

function mkSummary(over: Partial<DashboardSummaryDto> = {}): DashboardSummaryDto {
  return {
    impressions: 1500,
    accepts: 500,
    convRate: 33.3,
    activeRules: 4,
    totalRules: 6,
    paidOut: 800_000,
    pendingPayout: 300_000,
    pilotPharmacies: 8,
    avgLiftPct: 12.4,
    topRules: [
      { id: 'r_1', label: 'Аквамарис', convRate: 40, accepts: 400 },
      { id: 'r_2', label: 'Линекс', convRate: 20, accepts: 100 },
    ],
    topPharmacies: [{ id: 'ph_1', name: 'Аптека Лидер', city: 'Алматы', rulesAccepted: 300 }],
    topProducts: [{ id: 'p_1', name: 'Аквамарис', revenue: 500_000 }],
    from: '2026-11-01',
    to: '2026-11-03',
    soldUnder2m: 300,
    revenue: 70_000,
    pharmacies: 12,
    medianSecondsToSale: 114,
    daily: [
      { date: '2026-11-01', shown: 500, sold: 100, soldUnder2m: 60, revenue: 20_000, pharmacies: 10 },
      { date: '2026-11-02', shown: 0, sold: 0, soldUnder2m: 0, revenue: 0, pharmacies: 0 },
      { date: '2026-11-03', shown: 1000, sold: 400, soldUnder2m: 240, revenue: 50_000, pharmacies: 12 },
    ],
    promo: {
      activePromos: 110,
      receipts: 20_000,
      revenue: 60_000_000,
      promoReceipts: 700,
      packs: 812.6,
      amount: 1_500_000,
      bonus: 64_000,
      pharmacies: 300,
      pharmacists: 410,
      daily: [
        { date: '2026-11-01', receipts: 10_000, revenue: 30_000_000, promoReceipts: 300, packs: 350, amount: 700_000, bonus: 30_000 },
        { date: '2026-11-02', receipts: 0, revenue: 0, promoReceipts: 0, packs: 0, amount: 0, bonus: 0 },
        { date: '2026-11-03', receipts: 10_000, revenue: 30_000_000, promoReceipts: 400, packs: 462.6, amount: 800_000, bonus: 34_000 },
      ],
    },
    ...over,
  }
}

function setSummary(data: DashboardSummaryDto | undefined, extra: Record<string, unknown> = {}) {
  dashHooks.useDashboardSummary.mockReturnValue({
    data,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    ...extra,
  })
}

function mkAnalytics(over: Partial<RecommendationAnalyticsDto> = {}): RecommendationAnalyticsDto {
  return {
    windowDays: 90,
    shown: 2,
    converted: 1,
    convRate: 50,
    convertedUnder2m: 1,
    avgSecondsToSale: 65,
    medianSecondsToSale: 65,
    attributedRevenue: 4500,
    buckets: [],
    page: 0,
    pageSize: 50,
    totalElements: 3,
    totalPages: 1,
    log: [
      {
        id: 'rec_1',
        type: 'show',
        at: '2026-06-26T10:00:00Z',
        title: 'SelfieLab Zen',
        triggerName: 'Супрастин',
        pharmacyId: 'ph_1',
        pharmacyName: 'Аптека Центр',
        pharmacistId: 'u_1',
        pharmacistName: 'Иван',
        amount: 4500,
        converted: true,
        secondsToSale: 65,
        units: null,
        saleId: null,
      },
      // Один чек (sale_1) = две позиции = две строки журнала, связанные saleId.
      {
        id: 'sale_1#0',
        type: 'sale',
        at: '2026-06-26T10:01:05Z',
        title: 'Аквамарис',
        triggerName: null,
        pharmacyId: 'ph_1',
        pharmacyName: 'Аптека Центр',
        pharmacistId: 'u_1',
        pharmacistName: 'Иван',
        pharmacistSource: 'standardn_name_match',
        amount: 2100,
        converted: false,
        secondsToSale: 65, // позиция рекомендованного товара — чип «через … после показа»
        units: 2,
        saleId: 'sale_1',
      },
      {
        id: 'sale_1#1',
        type: 'sale',
        at: '2026-06-26T10:01:05Z',
        title: 'Цитрамон-П табл №10',
        triggerName: null,
        pharmacyId: 'ph_1',
        pharmacyName: 'Аптека Центр',
        pharmacistId: 'u_1',
        pharmacistName: 'Иван',
        amount: 1100,
        converted: false,
        secondsToSale: null,
        units: 1,
        saleId: 'sale_1',
      },
    ],
    ...over,
  }
}

function setAnalytics(
  data: RecommendationAnalyticsDto | undefined,
  extra: Record<string, unknown> = {},
) {
  dashHooks.useRecommendationAnalytics.mockReturnValue({
    data,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
    ...extra,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  useUiStore.setState({ language: 'ru' })
  setSummary(mkSummary())
  setAnalytics(mkAnalytics())
  dashHooks.useSubstitutionSellers.mockReturnValue({
    data: { shown: 0, done: 0, amount: 0, cells: [], sellers: [], pharmacies: [] },
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  })
  dashHooks.useTillPresence.mockReturnValue({
    data: { onlineNow: 541, pharmaciesNow: 447, activePharmacies: 536, daily: [] },
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  })
  coverageHook.usePharmacistCoverage.mockReturnValue({
    data: mkCoverage(),
    isLoading: false,
    isError: false,
    isFetching: false,
    error: null,
    refetch: vi.fn(),
  })
})

afterEach(() => useUiStore.setState({ language: 'ru' }))

it.each([
  ['ru', '01.11.2026 - 03.11.2026', 'дней: 3', 'Сумма проданного по подсказкам', 'Одобрено к выплате', 'сумма позиции чека'],
  ['kk', '01.11.2026 - 03.11.2026', 'күн саны: 3', 'Ұсыныстар бойынша сатылған сома', 'Төлеуге мақұлданды', 'чек позициясының сомасы'],
] as const)('names the chosen days and explains the amounts in %s', (language, days, count, metric, payout, note) => {
  useUiStore.setState({ language })
  renderPage('/dashboard?from=2026-11-01&to=2026-11-03')

  expect(screen.getByTestId('an-period-line')).toHaveTextContent(days)
  expect(screen.getByTestId('an-period-line')).toHaveTextContent(count)
  expect(screen.getByText(metric)).toBeInTheDocument()
  expect(screen.getByText(payout)).toBeInTheDocument()
  expect(screen.getByTestId('recan-amount-note')).toHaveTextContent(note)
  // Every block asks for the same days.
  expect(dashHooks.useDashboardSummary).toHaveBeenLastCalledWith({ from: '2026-11-01', to: '2026-11-03' })
  expect(dashHooks.useRecommendationAnalytics).toHaveBeenLastCalledWith(0, 50, { from: '2026-11-01', to: '2026-11-03' })
  // Offer prices of sold tips, top products and receipt item totals stay apart.
  const moneyText = (amount: number) => formatKzt(amount).replace(/\s/g, ' ')
  expect(screen.getByTestId('dash-summary-kpis')).toHaveTextContent(moneyText(70_000))
  expect(screen.getByTestId('dash-top-products-p_1')).toHaveTextContent(moneyText(500_000))
  expect(screen.getByTestId('recan-row-rec_1')).toHaveTextContent(moneyText(4500))
  expect(screen.getByTestId('recan-row-sale_1#0')).toHaveTextContent(moneyText(2100))
  expect(screen.getByTestId('recan-row-sale_1#0')).not.toHaveTextContent(moneyText(4500))
})

describe('DashboardPage — период для всей страницы', () => {
  it('без дат в адресе: последние 30 дней по Алматы, кнопка «30 дней» нажата', () => {
    renderPage()
    const today = almatyToday()
    const period = { from: addDays(today, -29), to: today }
    expect(dashHooks.useDashboardSummary).toHaveBeenLastCalledWith(period)
    expect(screen.getByTestId('an-preset-d30')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('an-period-line')).toHaveTextContent('дней: 30')
  })

  it('кнопка «7 дней» меняет период у сводки, журнала и графиков фармацевтов', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(screen.getByTestId('an-preset-d7'))
    const today = almatyToday()
    const period = { from: addDays(today, -6), to: today }
    expect(dashHooks.useDashboardSummary).toHaveBeenLastCalledWith(period)
    expect(dashHooks.useRecommendationAnalytics).toHaveBeenLastCalledWith(0, 50, period)
    expect(screen.getByTestId('an-preset-d7')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('an-from')).toHaveValue(period.from)
  })

  it('перевёрнутые даты и даты из будущего приводятся к понятному периоду', () => {
    renderPage('/dashboard?from=2026-11-05&to=2026-11-01')
    expect(dashHooks.useDashboardSummary).toHaveBeenLastCalledWith({ from: '2026-11-01', to: '2026-11-05' })
  })

  it('графики по дням: показы, продажи по подсказке и конверсия', () => {
    renderPage()
    const charts = screen.getByTestId('an-charts')
    expect(within(charts).getByText('Показы подсказок по дням')).toBeInTheDocument()
    expect(within(charts).getByText('Продажи по подсказке по дням')).toBeInTheDocument()
    expect(within(charts).getByText('Доля показов, которые закончились продажей, %')).toBeInTheDocument()
    expect(within(charts).getAllByRole('img')).toHaveLength(3)
  })

  it('один день в периоде: вместо графиков понятная подсказка', () => {
    setSummary(mkSummary({ daily: [mkSummary().daily![0]] }))
    renderPage()
    expect(screen.queryByTestId('an-charts')).not.toBeInTheDocument()
    expect(screen.getByTestId('an-few-days')).toBeInTheDocument()
  })

  it('блок «Как считаются цифры» объясняет показ, продажу, промо и время Алматы, без «2 минут»', () => {
    renderPage()
    const how = screen.getByTestId('an-how')
    expect(how).toHaveTextContent('по времени Алматы')
    expect(how).toHaveTextContent('в том же чеке')
    expect(how).toHaveTextContent('Купили следующим чеком: не считается')
    expect(how).toHaveTextContent('любая продажа, по подсказке или без')
    expect(how).not.toHaveTextContent('2 минут')
  })

  it('промо-товары: все продажи по чекам, сколько, на какую сумму, какая доля чеков, бонус', () => {
    renderPage()
    const promo = screen.getByTestId('an-promo')
    expect(promo).toHaveTextContent('Активных промо в админке: 110')
    const kpis = screen.getByTestId('an-promo-kpis')
    expect(kpis).toHaveTextContent('Продано промо-товаров, упаковок')
    expect(kpis).toHaveTextContent('813')
    expect(kpis).toHaveTextContent('в 700 чеках')
    expect(kpis).toHaveTextContent('2,5% от суммы всех чеков')
    expect(kpis).toHaveTextContent('3,5%')
    expect(kpis).toHaveTextContent('700 из 20 000 чеков')
    expect(kpis).toHaveTextContent('Бонус фармацевтам за эти продажи')
    expect(screen.getByTestId('an-promo-small')).toHaveTextContent('410')
    expect(screen.getByTestId('an-promo-charts')).toBeInTheDocument()
    // promo goes before the tips
    expect(promo.compareDocumentPosition(screen.getByTestId('an-hints')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('пока подневные суммы досчитываются, вместо промо-блока одна строка, остальная сводка на месте', () => {
    setSummary(mkSummary({ promo: null, promoPending: { readyDays: 12, days: 30 } }))
    renderPage()
    expect(screen.queryByTestId('an-promo')).not.toBeInTheDocument()
    expect(screen.getByTestId('an-promo-pending')).toHaveTextContent('досчитываются: готово 12 из 30 дн.')
    expect(screen.getByTestId('an-hints')).toBeInTheDocument()
  })

  it('под долей чеков с промо стоит график чеков по нашей рекомендации, наведение отмечает день на обоих', async () => {
    const day = (date: string, tipReceipts: number) => ({
      date, receipts: 100, revenue: 1000, promoReceipts: 5, packs: 5, amount: 500, bonus: 50, tipReceipts,
    })
    const promo = { ...mkSummary().promo!, tipReceipts: 9, daily: [day('2026-12-01', 2), day('2026-12-02', 7)] }
    setSummary(mkSummary({ promo }))
    renderPage()
    const card = screen.getByTestId('an-promo-tips')
    expect(card).toHaveTextContent('Чеки по нашей рекомендации по дням, шт')
    expect(card).toHaveTextContent('За период: 9')
    const charts = within(card).getAllByRole('img')
    expect(charts).toHaveLength(2)
    expect(charts[1]).toHaveTextContent('7 чеков')
    fireEvent.pointerMove(charts[0].querySelector('rect')!, { clientX: 0 })
    expect(within(card).getByText('2', { selector: 'strong' })).toBeInTheDocument()
    expect(within(card).getByText('5%', { selector: 'strong' })).toBeInTheDocument()
  })

  it('без блока промо от старого сервера страница не ломается', () => {
    setSummary(mkSummary({ promo: undefined }))
    renderPage()
    expect(screen.queryByTestId('an-promo')).not.toBeInTheDocument()
    expect(screen.getByTestId('dash-summary-kpis')).toBeInTheDocument()
  })

  it('панель периода прилипает к верху при прокрутке', () => {
    renderPage()
    expect(screen.getByTestId('an-period').className.split(' ')).toEqual(expect.arrayContaining(['sticky', '-top-4']))
  })
})

function renderPage(url = '/dashboard') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <ToastHost>
          <DashboardPage />
        </ToastHost>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('DashboardPage — рендер', () => {
  it('показывает автоматическое сопоставление через вход ePharm отдельно от правила HQ', () => {
    const analytics = mkAnalytics()
    analytics.log[1].pharmacistSource = 'standardn_rps_binding'
    setAnalytics(analytics)
    renderPage()
    const badge = screen.getByText('Сопоставлен через ePharm')
    expect(badge).toHaveAttribute(
      'title',
      'ИИН или полное имя совпали с пользователем Стандарт-Н на этой кассе',
    )
    const row = badge.closest('tr')!
    expect(within(row).getByText('Иван')).toBeInTheDocument()
    expect(within(row).queryByText('Standard-N: правило')).not.toBeInTheDocument()
  })

  it('H1 «Аналитика», плитки без «из N» и без архивного счёта', () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Аналитика' })).toBeInTheDocument()
    const kpis = screen.getByTestId('dash-summary-kpis')
    expect(kpis).toHaveTextContent('Показано подсказок')
    expect(kpis).toHaveTextContent('Продано по подсказке')
    expect(kpis).toHaveTextContent('33,3% от показов')
    expect(screen.queryByText(/за 2 минуты/)).not.toBeInTheDocument()
    expect(screen.queryByText(/медиана/i)).not.toBeInTheDocument()
    expect(screen.queryByText('из 6')).not.toBeInTheDocument()
    expect(screen.queryByText('Активных правил')).not.toBeInTheDocument()
    expect(screen.queryByText(/Отчёты производителю/)).not.toBeInTheDocument()
  })

  it('топ-3 списка показывают реальные строки', () => {
    renderPage()
    expect(screen.getByTestId('dash-top-rules-r_1')).toBeInTheDocument()
    expect(screen.getByTestId('dash-top-pharmacies-ph_1')).toBeInTheDocument()
    expect(screen.getByTestId('dash-top-products-p_1')).toBeInTheDocument()
    expect(screen.getByText('Аптека Лидер')).toBeInTheDocument()
  })

  it('страница начинается с блока «Фармацевты в ePharm»: он выше KPI рекомендаций и журнала', () => {
    renderPage()
    const usage = screen.getByTestId('usage-block')
    expect(within(usage).getByRole('heading', { name: 'Фармацевты в ePharm' })).toBeInTheDocument()
    const follows = (node: HTMLElement) =>
      usage.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING
    expect(follows(screen.getByTestId('dash-summary-kpis'))).toBeTruthy()
    expect(follows(screen.getByTestId('dash-top-rules'))).toBeTruthy()
    expect(follows(screen.getByTestId('recan-table'))).toBeTruthy()
    expect(usage).toHaveTextContent('Работали с ePharm сегодня')
    expect(usage).toHaveTextContent('Работали с ePharm за 7 дней')
    // The same query as the «Покрытие» tab, the whole life of the system.
    expect(coverageHook.usePharmacistCoverage).toHaveBeenCalledWith(366)
  })

  it.each([
    ['ru', ['Динамика принятых рекомендаций', 'Pilot vs Control', 'Карта активности']],
    ['kk', ['Қабылданған ұсыныстар динамикасы', 'Pilot vs Control', 'Белсенділік картасы']],
  ] as const)('пустых блоков «Пилот против контроля» и «Карта активности» больше нет (%s)', (language, gone) => {
    useUiStore.setState({ language })
    renderPage()
    for (const text of gone) expect(screen.queryByText(new RegExp(text, 'i'))).not.toBeInTheDocument()
    expect(screen.queryByText(/пока недоступн|әзірге қолжетімсіз/i)).not.toBeInTheDocument()
  })

  it('остальные полезные блоки остаются: KPI, топ-списки, журнал', () => {
    renderPage()
    expect(screen.getByTestId('dash-summary-kpis')).toBeInTheDocument()
    expect(screen.getByTestId('dash-top-rules')).toBeInTheDocument()
    expect(screen.getByTestId('dash-top-pharmacies')).toBeInTheDocument()
    expect(screen.getByTestId('dash-top-products')).toBeInTheDocument()
    expect(screen.getByTestId('recan-table')).toBeInTheDocument()
  })

  it('на телефоне KPI и топ-списки идут в 2 и 1 колонку, на широком экране как раньше', () => {
    renderPage()
    expect(screen.getByTestId('an-promo-kpis').className).toMatch(/\bgrid-cols-2\b.*\blg:grid-cols-4\b/)
    expect(screen.getByTestId('dash-summary-kpis').className).toMatch(/\bgrid-cols-2\b.*\blg:grid-cols-3\b/)
    const top = screen.getByTestId('dash-top-rules').closest('.grid') as HTMLElement
    expect(top.className).toMatch(/\bgrid-cols-1\b.*\blg:grid-cols-3\b/)
  })

  it('ошибка блока фармацевтов не ломает остальную страницу', () => {
    coverageHook.usePharmacistCoverage.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      isFetching: false,
      error: new Error('coverage down'),
      refetch: vi.fn(),
    })
    renderPage()
    expect(screen.getByTestId('usage-state')).toHaveTextContent('coverage down')
    expect(screen.getByTestId('dash-summary-kpis')).toBeInTheDocument()
    expect(screen.getByTestId('recan-table')).toBeInTheDocument()
  })
})

describe('DashboardPage — пустые топ-списки', () => {
  it('Empty в каждом топе когда массив пуст', () => {
    setSummary(mkSummary({ topRules: [], topPharmacies: [], topProducts: [] }))
    renderPage()
    expect(screen.getAllByText(/Нет данных/i).length).toBeGreaterThanOrEqual(3)
  })
})

describe('DashboardPage — Журнал показов и продаж (V032)', () => {
  it.each([
    ['ru', 'Возврат', 'Продажа'],
    ['kk', 'Қайтару', 'Сату'],
  ] as const)('отличает возврат от продажи по статусу API в %s', (language, refund, sale) => {
    useUiStore.setState({ language })
    const analytics = mkAnalytics()
    // Status is authoritative, not a Russian prefix in the product title.
    analytics.log[1].receiptStatus = 'refund'
    setAnalytics(analytics)
    renderPage()

    const row = screen.getByTestId('recan-row-sale_1#0')
    const badge = within(row).getByText(refund)
    expect(badge).toHaveClass('chip-amber')
    expect(badge).not.toHaveClass('chip-green')
    expect(within(row).queryByText(sale)).not.toBeInTheDocument()
    expect(row).toHaveTextContent(formatKzt(2100).replace(/\s/g, ' '))
    expect(row).not.toHaveTextContent('-2')
    expect(row).not.toHaveTextContent('после показа')
    expect(row).not.toHaveTextContent('кейін')
  })

  it.each([undefined, null])('сохраняет продажу для старого API со статусом %s и не угадывает статус по названию', (receiptStatus) => {
    const analytics = mkAnalytics()
    analytics.log[1].receiptStatus = receiptStatus
    analytics.log[1].title = 'Возврат: название из старого источника'
    setAnalytics(analytics)
    renderPage()

    const row = screen.getByTestId('recan-row-sale_1#0')
    expect(within(row).getByText('Продажа')).toHaveClass('chip-green')
    expect(within(row).queryByText('Возврат')).not.toBeInTheDocument()
  })

  it('первая загрузка журнала не подменяет данные нулевыми KPI или пустым периодом', () => {
    setAnalytics(undefined, { isLoading: true, isFetching: true })
    renderPage()

    expect(screen.getByRole('status')).toHaveTextContent('Загружаем журнал…')
    expect(screen.queryByTestId('recan-kpis')).not.toBeInTheDocument()
    expect(screen.queryByText('Пока нет событий за период')).not.toBeInTheDocument()
    expect(screen.queryByTestId('recan-table')).not.toBeInTheDocument()
  })

  it('ошибка первой загрузки журнала явно показана без ложных нулей, повтор доступен', async () => {
    const refetch = vi.fn()
    setAnalytics(undefined, { isError: true, error: new Error('journal failed'), refetch })
    const user = userEvent.setup()
    renderPage()

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Не удалось загрузить журнал')
    expect(alert).toHaveTextContent('journal failed')
    expect(screen.queryByTestId('recan-kpis')).not.toBeInTheDocument()
    expect(screen.queryByText('Пока нет событий за период')).not.toBeInTheDocument()
    await user.click(within(alert).getByRole('button', { name: 'Повторить' }))
    expect(refetch).toHaveBeenCalledOnce()
  })

  it('ошибка обновления сохраняет последние KPI и строки, но предупреждает об их актуальности', async () => {
    const refetch = vi.fn()
    setAnalytics(mkAnalytics(), { isError: true, error: new Error('refresh failed'), refetch })
    const user = userEvent.setup()
    renderPage()

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Не удалось обновить (refresh failed)')
    expect(alert).toHaveTextContent('Показаны последние сохранённые')
    expect(screen.getByTestId('recan-row-rec_1')).toHaveTextContent('SelfieLab Zen')
    expect(screen.getByTestId('recan-row-sale_1#0')).toHaveTextContent('Аквамарис')
    expect(screen.queryByText('Пока нет событий за период')).not.toBeInTheDocument()
    await user.click(within(alert).getByRole('button', { name: 'Повторить' }))
    expect(refetch).toHaveBeenCalledOnce()
  })

  it('повтор загрузки журнала недоступен, пока запрос уже выполняется', () => {
    setAnalytics(undefined, { isError: true, isFetching: true, error: new Error('retrying') })
    renderPage()

    expect(
      within(screen.getByRole('alert')).getByRole('button', { name: 'Повторить' }),
    ).toBeDisabled()
  })

  it('KPI + единый лог: строка показа и строка продажи', () => {
    renderPage()
    // показ
    expect(screen.getByTestId('recan-row-rec_1')).toBeInTheDocument()
    expect(screen.getByText('SelfieLab Zen')).toBeInTheDocument() // что рекомендовали
    expect(screen.getByText(/выбрали: Супрастин/)).toBeInTheDocument() // что выбрал покупатель
    // продажа: каждая позиция чека — отдельной строкой со своим кол-вом и суммой
    const pos0 = screen.getByTestId('recan-row-sale_1#0')
    const pos1 = screen.getByTestId('recan-row-sale_1#1')
    expect(screen.getByText('Фармацевт / продавец')).toBeInTheDocument()
    expect(within(pos0).getByText('Аквамарис')).toBeInTheDocument()
    expect(within(pos0).getByText('Иван')).toBeInTheDocument()
    expect(within(pos0).getByText('Сопоставлено по ФИО Standard-N')).toBeInTheDocument()
    expect(within(pos1).getByText('Цитрамон-П табл №10')).toBeInTheDocument()
    expect(screen.getByTestId('recan-units-sale_1#0')).toHaveTextContent('2 шт')
    expect(screen.getByTestId('recan-units-sale_1#1')).toHaveTextContent('1 шт')
    // 01.12.2026: время до продажи не показываем, проданный показ отмечен просто «Продажа»
    expect(within(screen.getByTestId('recan-row-rec_1')).getByText('Продажа')).toBeInTheDocument()
    expect(screen.getByTestId("recan-table")).not.toHaveTextContent("после показа")
  })

  it('пустой период → Empty', () => {
    setAnalytics(mkAnalytics({ log: [], shown: 0, converted: 0, totalElements: 0, totalPages: 0 }))
    renderPage()
    expect(screen.getByText(/Пока нет событий за период/i)).toBeInTheDocument()
  })

  it.each([null, -30])('не выдумывает нулевой или отрицательный интервал продажи при времени %s', (seconds) => {
    const analytics = mkAnalytics()
    analytics.log[0].secondsToSale = seconds
    analytics.log[1].secondsToSale = seconds
    setAnalytics(analytics)
    renderPage()

    const show = screen.getByTestId('recan-row-rec_1')
    expect(within(show).getByText('Продажа')).toBeInTheDocument()
    expect(show).not.toHaveTextContent('Продано ·')
    expect(screen.getByTestId('recan-row-sale_1#0')).not.toHaveTextContent('после показа')
  })

  it('время до продажи в журнале не показывается и при нулевом интервале', () => {
    const analytics = mkAnalytics()
    analytics.log[0].secondsToSale = 0
    analytics.log[1].secondsToSale = 0
    setAnalytics(analytics)
    renderPage()

    expect(screen.getByTestId('recan-row-rec_1')).not.toHaveTextContent('0 с')
    expect(screen.getByTestId('recan-row-sale_1#0')).not.toHaveTextContent('после показа')
  })

  it('переключает страницы и показывает полный размер журнала', async () => {
    setAnalytics(mkAnalytics({ totalElements: 123, totalPages: 3 }))
    const user = userEvent.setup()
    renderPage()

    expect(screen.getByTestId('recan-pagination')).toHaveTextContent('Показано 1–50 из 123')
    await user.click(screen.getByRole('button', { name: 'Перейти на страницу 2' }))
    expect(dashHooks.useRecommendationAnalytics).toHaveBeenLastCalledWith(1, 50, expect.objectContaining({ to: almatyToday() }))
  })
})

describe('DashboardPage — loading/error', () => {
  it('isLoading без data — загрузка без ложных нулевых метрик и пустых топов', () => {
    setSummary(undefined, { isLoading: true })
    renderPage()
    expect(screen.getByTestId('dash-summary-state')).toHaveTextContent('загрузка…')
    expect(screen.queryByTestId('dash-summary-kpis')).not.toBeInTheDocument()
    expect(screen.queryByText('Нет активности')).not.toBeInTheDocument()
    expect(screen.queryByText('Нет данных')).not.toBeInTheDocument()
    expect(screen.getByTestId('recan-table')).toBeInTheDocument()
  })

  it('isError без data — баннер + Повторить', async () => {
    const refetch = vi.fn()
    setSummary(undefined, { isError: true, error: new Error('boom'), refetch })
    const user = userEvent.setup()
    renderPage()
    expect(screen.getByText(/Не удалось загрузить сводку/i)).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('boom')
    expect(screen.queryByTestId('dash-summary-kpis')).not.toBeInTheDocument()
    expect(screen.queryByText('Нет данных')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Повторить/ }))
    expect(refetch).toHaveBeenCalled()
  })

  it('ошибка обновления сводки сохраняет числа и топы с явным предупреждением', async () => {
    const refetch = vi.fn()
    setSummary(mkSummary(), { isError: true, error: new Error('summary refresh failed'), refetch })
    const user = userEvent.setup()
    renderPage()

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('summary refresh failed')
    expect(alert).toHaveTextContent('Показаны последние сохранённые')
    expect(screen.getByTestId('dash-summary-kpis')).toHaveTextContent('33,3% от показов')
    expect(screen.getByTestId('dash-top-rules-r_1')).toBeInTheDocument()
    await user.click(within(alert).getByRole('button', { name: 'Повторить' }))
    expect(refetch).toHaveBeenCalledOnce()
  })

  it('повтор сводки недоступен, пока запрос уже выполняется', () => {
    setSummary(undefined, { isError: true, isFetching: true, error: new Error('retrying') })
    renderPage()
    expect(within(screen.getByRole('alert')).getByRole('button', { name: 'Повторить' })).toBeDisabled()
  })
})

describe('DashboardPage: подсказки «?» и ширина журнала', () => {
  it('у журнала и у каждого показателя есть подсказка простыми словами', () => {
    renderPage()
    expect(
      screen.getByRole('button', { name: 'Что это? Журнал: показы и чеки' }),
    ).toHaveAccessibleDescription(/два вида строк/)
    expect(screen.getByRole('button', { name: 'Что это? Показано подсказок' })).toHaveAccessibleDescription(
      /касса показала фармацевту окно с подсказкой/,
    )
    expect(screen.getByRole('button', { name: 'Что это? Продано по подсказке' })).toHaveAccessibleDescription(
      /следующий чек уже не считается/,
    )
    expect(screen.getByRole('button', { name: 'Что это? Доля чеков с промо-товаром' })).toHaveAccessibleDescription(
      /хотя бы один промо-товар/,
    )
    expect(
      screen.getByRole('button', { name: 'Что это? Сумма проданного по подсказкам' }),
    ).toHaveAccessibleDescription(/не выручка чеков и не бонусы/)
    expect(
      screen.getByRole('button', { name: 'Что это? Бонус фармацевтам за эти продажи' }),
    ).toHaveAccessibleDescription(/бонус за упаковку из карточки промо/)
  })

  it('таблица журнала лежит в своём прокручиваемом блоке и тянется на всю его ширину', () => {
    setAnalytics(mkAnalytics())
    renderPage()
    const table = screen.getByTestId('recan-table')
    expect(table.className).toContain('w-full')
    expect(table.parentElement?.className).toContain('overflow-x-auto')
  })

  it('те же подсказки по-казахски, когда выбран казахский', () => {
    useUiStore.setState({ language: 'kk' })
    renderPage()
    expect(screen.getByRole('button', { name: 'Бұл не? Көрсетілген ұсыныстар' })).toHaveAccessibleDescription(
      /Касса фармацевтке ұсыныс терезесін неше рет көрсетті/,
    )
    expect(screen.getByTestId('an-how')).toHaveTextContent('Алматы уақыты бойынша')
  })
})

describe('DashboardPage — маленькие доли', () => {
  it('24 продажи из 74 579 показов это 0,03%, а не «0%»', () => {
    setSummary(mkSummary({ impressions: 74_579, accepts: 24, convRate: 0 }))
    renderPage()
    expect(screen.getByTestId('dash-summary-kpis')).toHaveTextContent('0,03% от показов')
  })
})
