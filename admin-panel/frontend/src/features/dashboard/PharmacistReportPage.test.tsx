import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { useUiStore } from '@/app/store'
import type { PharmacistEventsDto, PharmacistReportDto, PharmacistReportRowDto } from '@/lib/api-types'
import PharmacistReportPage from './PharmacistReportPage'
import { groupReport, hasWork, nextSort, reportTotals, searchReport, sortReport } from './pharmacistReport'
import { fmtElapsed } from './eventTime'

const hooks = vi.hoisted(() => ({ usePharmacistReport: vi.fn(), usePharmacistEvents: vi.fn() }))
vi.mock('@/lib/queries/dashboard', () => hooks)
const files = vi.hoisted(() => ({ downloadReport: vi.fn(), saveReport: vi.fn() }))
vi.mock('@/features/reports/ledgerReports', () => files)

const row = (id: string, over: Partial<PharmacistReportRowDto> = {}): PharmacistReportRowDto => ({
  id,
  name: id,
  pharmacyName: `Аптека ${id}`,
  city: 'Алматы',
  activeDays: 0,
  receipts: 0,
  packs: 0,
  amount: 0,
  promoPacks: 0,
  promoAmount: 0,
  shown: 0,
  accepted: 0,
  bonus: 0,
  ...over,
})
const rows = [
  row('Анна', { activeDays: 20, receipts: 10, packs: 30.5, amount: 90_000, promoPacks: 2, promoAmount: 5_000, shown: 40, accepted: 1, bonus: 1_200 }),
  row('Болат', { activeDays: 5, receipts: 3, packs: 4, amount: 12_000, shown: 2, accepted: 2, city: 'Астана' }),
  row('Вера', { activeDays: 1 }),
  // Sold and was shown nothing in those days, but the premium of an earlier sale came in: she has a row.
  row('Гульнар', { bonus: 3_000 }),
]
const led = [
  row('Анна', { receipts: 10, packs: 30, amount: 90_000, activeDays: 20, division: 1, director: 'Глава Один', manager: 'Первая А. А.' }),
  row('Болат', { receipts: 3, packs: 4, amount: 12_000, division: 1, director: 'Глава Один', manager: 'Вторая Б. Б.' }),
  row('Дана', { receipts: 1, packs: 1, amount: 1_000, division: null }),
]
const report = (over: Partial<PharmacistReportDto> = {}): PharmacistReportDto => ({
  from: '2026-11-25',
  to: '2026-12-02',
  activeFrom: '2026-11-03',
  activeTo: '2026-12-02',
  missingDays: 0,
  rows,
  unknown: { receipts: 7, amount: 1500, shown: 3, accepted: 0 },
  ...over,
})
const events: PharmacistEventsDto = {
  counts: { all: 45, shown: 40, accepted: 1, sales: 4, promo: 1 },
  page: 0,
  pageSize: 20,
  total: 45,
  entries: [
    { type: 'tip', id: 't1', at: '2026-12-02T05:00:00Z', pharmacyName: 'Аптека 1', amount: 1500, title: 'Лифта', triggerName: 'Виагра', accepted: true, secondsToSale: 65, refund: false, items: [], tips: [] },
    { type: 'tip', id: 't2', at: '2026-12-02T04:00:00Z', pharmacyName: 'Аптека 1', amount: 900, title: 'Тайлолфен', triggerName: null, accepted: false, secondsToSale: null, refund: false, items: [], tips: [] },
    { type: 'sale', id: 's1', at: '2026-12-02T05:01:05Z', pharmacyName: 'Аптека 1', amount: 2000, title: '', triggerName: null, accepted: false, secondsToSale: null, refund: false, items: [{ name: 'Лифта', qty: 1, total: 1500, promo: true }, { name: 'Бинт', qty: 0.5, total: 500, promo: false }], tips: ['Лифта'] },
    { type: 'sale', id: 's2', at: '2026-12-01T05:00:00Z', pharmacyName: 'Аптека 1', amount: 700, title: '', triggerName: null, accepted: false, secondsToSale: null, refund: true, items: [{ name: '', qty: 1, total: 700, promo: false }], tips: [] },
  ],
}
const query = (over: object) => ({ data: undefined, isError: false, error: null, isFetching: false, refetch: vi.fn(), ...over })
const show = () =>
  render(
    <MemoryRouter initialEntries={['/dashboard/pharmacists?from=2026-11-25&to=2026-12-02']}>
      <PharmacistReportPage />
    </MemoryRouter>,
  )
const order = () =>
  screen.getAllByTestId(/^prep-row-/).map((el) => el.getAttribute('data-testid')?.replace('prep-row-', ''))
const wide = (on: boolean) =>
  vi.stubGlobal('matchMedia', () => ({ matches: on, addEventListener: vi.fn(), removeEventListener: vi.fn() }))

beforeEach(() => {
  useUiStore.setState({ language: 'ru' })
  hooks.usePharmacistReport.mockReturnValue(query({ data: report() }))
  hooks.usePharmacistEvents.mockReturnValue(query({ data: events }))
  wide(true)
})
afterEach(() => vi.unstubAllGlobals())

describe('report by pharmacist: rows', () => {
  it('sorts by turnover until a column is chosen, searches and adds up', () => {
    expect(sortReport(rows, null).map((r) => r.id)).toEqual(['Анна', 'Болат', 'Вера', 'Гульнар'])
    expect(sortReport(rows, { by: 'accepted', dir: 'desc' }).map((r) => r.id)).toEqual(['Болат', 'Анна', 'Вера', 'Гульнар'])
    expect(sortReport(rows, { by: 'bonus', dir: 'desc' }).map((r) => r.id)).toEqual(['Гульнар', 'Анна', 'Болат', 'Вера'])
    expect(sortReport(rows, { by: 'amount', dir: 'asc' }).map((r) => r.id)).toEqual(['Вера', 'Гульнар', 'Болат', 'Анна'])
    expect(sortReport(rows, { by: 'name', dir: 'desc' }).map((r) => r.id)).toEqual(['Гульнар', 'Вера', 'Болат', 'Анна'])
    expect(rows.filter(hasWork).map((r) => r.id)).toEqual(['Анна', 'Болат', 'Гульнар'])
    expect(hasWork(row('Минус', { bonus: -200 }))).toBe(true)
    expect(searchReport(rows, ' астана ').map((r) => r.id)).toEqual(['Болат'])
    expect(nextSort(null, 'amount')).toEqual({ by: 'amount', dir: 'desc' })
    expect(nextSort({ by: 'amount', dir: 'desc' }, 'amount')).toEqual({ by: 'amount', dir: 'asc' })
    expect(nextSort({ by: 'amount', dir: 'asc' }, 'amount')).toBeNull()
    expect(nextSort({ by: 'amount', dir: 'desc' }, 'name')).toEqual({ by: 'name', dir: 'asc' })
    expect(reportTotals(rows.filter(hasWork))).toMatchObject({ people: 3, packs: 34.5, amount: 102_000, shown: 42, accepted: 3, bonus: 4_200 })
    expect([fmtElapsed(40), fmtElapsed(120), fmtElapsed(125), fmtElapsed(3780)]).toEqual(['40 сек', '2 мин', '2 мин 5 сек', '1 ч 3 мин'])
  })

  it('shows Sasha\'s columns with «Итого» on top, leaves out pharmacists with nothing, and says how to read it', () => {
    show()
    const table = screen.getByTestId('prep-table')
    const headings = within(table).getAllByRole('columnheader').map((h) => h.textContent)
    expect(headings.slice(1, 11)).toEqual([
      'Фармацевт',
      'Активных дней за последние 30',
      'Продал, штук',
      'Продал на сумму',
      'Продал промо, штук',
      'Продал промо на сумму',
      'Показано наших рекомендаций',
      'Принято рекомендаций(засчитываем, если товар в том же чеке; лимита времени нет)',
      'Заработал бонусов(зачислено на баланс за эти дни)',
      '',
    ])
    const total = within(screen.getByTestId('prep-total')).getAllByRole('cell').map((c) => c.textContent?.replace(/\s/g, ' '))
    expect(total.slice(1, 10)).toEqual(['Итого, фармацевтов: 3', '', '34,5', '102 000 ₸', '2', '5 000 ₸', '42', '3', '4 200 ₸'])
    expect(order()).toEqual(['Анна', 'Болат', 'Гульнар'])
    const cells = within(screen.getByTestId('prep-row-Анна')).getAllByRole('cell').map((c) => c.textContent?.replace(/\s/g, ' '))
    expect(cells.slice(2, 10)).toEqual(['20', '30,5', '90 000 ₸', '2', '5 000 ₸', '40', '1', '1 200 ₸'])
    expect(screen.getByTestId('prep-count')).toHaveTextContent('Фармацевтов в списке: 3. Без продаж, показов и бонусов за эти даты, не показаны: 1')
    expect(screen.getByTestId('prep-rules')).toHaveTextContent('Выплаты и ручные правки баланса не входят')
    expect(screen.getByTestId('prep-how')).toHaveTextContent('третий снимает сортировку')
    expect(screen.queryByRole('button', { name: 'Были показы' })).not.toBeInTheDocument()
    expect(screen.getByTestId('prep-rules')).toHaveTextContent('03.11.2026 - 02.12.2026')
    expect(screen.getByTestId('prep-unknown')).toHaveTextContent('чеков 7')
  })

  it('a heading sorts down, then up, then switches sorting off', async () => {
    show()
    const heading = () => within(screen.getByTestId('prep-table')).getAllByRole('columnheader')[8]
    await userEvent.click(screen.getByTestId('prep-sort-accepted'))
    expect(order()).toEqual(['Болат', 'Анна', 'Гульнар'])
    expect(heading()).toHaveAttribute('aria-sort', 'descending')
    await userEvent.click(screen.getByTestId('prep-sort-accepted'))
    expect(order()).toEqual(['Гульнар', 'Анна', 'Болат'])
    expect(heading()).toHaveAttribute('aria-sort', 'ascending')
    await userEvent.click(screen.getByTestId('prep-sort-bonus'))
    expect(order()).toEqual(['Гульнар', 'Анна', 'Болат'])
    await userEvent.click(screen.getByTestId('prep-sort-bonus'))
    expect(order()).toEqual(['Болат', 'Анна', 'Гульнар'])
    await userEvent.click(screen.getByTestId('prep-sort-amount'))
    await userEvent.click(screen.getByTestId('prep-sort-amount'))
    expect(order()).toEqual(['Гульнар', 'Болат', 'Анна'])
    await userEvent.click(screen.getByTestId('prep-sort-amount'))
    expect(order()).toEqual(['Анна', 'Болат', 'Гульнар'])
    expect(within(screen.getByTestId('prep-table')).getAllByRole('columnheader').map((h) => h.getAttribute('aria-sort'))).not.toContain('descending')
  })

  it('searches and says when nobody is found', async () => {
    show()
    await userEvent.type(screen.getByTestId('prep-search'), 'астана')
    expect(order()).toEqual(['Болат'])
    expect(screen.getByTestId('prep-total')).toHaveTextContent('Итого, фармацевтов: 1')
    await userEvent.type(screen.getByTestId('prep-search'), ' нет такого')
    expect(screen.getByText(/Никого не нашли/)).toBeInTheDocument()
  })

  it('downloads the report of the chosen days as Excel', async () => {
    files.downloadReport.mockResolvedValue(new Blob(['x']))
    show()
    await userEvent.click(screen.getByRole('button', { name: 'Скачать в Excel' }))
    expect(files.downloadReport).toHaveBeenCalledWith(
      '/api/admin/dashboard/pharmacist-report.xlsx',
      { from: '2026-11-25', to: '2026-12-02' },
      expect.any(AbortSignal),
    )
    expect(files.saveReport).toHaveBeenCalledWith(expect.any(Blob), 'pharmacist-report-2026-11-25-2026-12-02.xlsx')
  })

  it('shows 25 rows a page', async () => {
    hooks.usePharmacistReport.mockReturnValue(
      query({ data: report({ rows: Array.from({ length: 30 }, (_, i) => row(`p${i}`, { shown: 30 - i })) }) }),
    )
    show()
    expect(order()).toHaveLength(25)
    await userEvent.click(screen.getByRole('button', { name: 'Следующая страница' }))
    expect(order()).toEqual(['p25', 'p26', 'p27', 'p28', 'p29'])
  })
})

describe('report by pharmacist: behind a row', () => {
  it('opens one pharmacist into tips and receipts, and closes', async () => {
    show()
    await userEvent.click(screen.getByTestId('prep-row-Анна'))
    expect(hooks.usePharmacistEvents).toHaveBeenLastCalledWith('Анна', 'all', 0, { from: '2026-11-25', to: '2026-12-02' })
    expect(screen.getByTestId('prep-event-t1')).toHaveTextContent('продан через 1 мин 5 сек после показа')
    expect(screen.getByTestId('prep-event-t1')).toHaveTextContent('выбрали: Виагра')
    expect(screen.getByTestId('prep-event-t2')).toHaveTextContent('Не принята')
    expect(screen.getByTestId('prep-event-s1')).toHaveTextContent('По рекомендации: Лифта')
    expect(within(screen.getByTestId('prep-event-s1')).getAllByText('промо')).toHaveLength(1)
    expect(screen.getByTestId('prep-event-s2')).toHaveTextContent('Возврат')
    expect(screen.getByTestId('prep-event-s2')).toHaveTextContent('Товар без названия')
    await userEvent.click(screen.getByRole('button', { name: 'Болат: показы и продажи' }))
    expect(screen.getAllByTestId('prep-events')).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: 'Болат: показы и продажи' }))
    expect(screen.queryByTestId('prep-events')).not.toBeInTheDocument()
  })

  it('asks for another kind from its first page and for the next page', async () => {
    show()
    await userEvent.click(screen.getByTestId('prep-row-Анна'))
    const list = within(screen.getByTestId('prep-events'))
    await userEvent.click(list.getByRole('button', { name: 'Следующая страница' }))
    expect(hooks.usePharmacistEvents.mock.lastCall?.slice(0, 3)).toEqual(['Анна', 'all', 1])
    await userEvent.click(list.getByRole('button', { name: 'Чеки с промо 1' }))
    expect(hooks.usePharmacistEvents.mock.lastCall?.slice(0, 3)).toEqual(['Анна', 'promo', 0])
  })

  it('says when there is nothing, and offers to try again after an error', async () => {
    hooks.usePharmacistEvents.mockReturnValue(query({ data: { ...events, total: 0, entries: [] } }))
    const { unmount } = show()
    await userEvent.click(screen.getByTestId('prep-row-Анна'))
    expect(screen.getByText('За выбранные дни ничего нет')).toBeInTheDocument()
    unmount()
    const refetch = vi.fn()
    hooks.usePharmacistEvents.mockReturnValue(query({ isError: true, error: new Error('x'), refetch }))
    show()
    await userEvent.click(screen.getByTestId('prep-row-Анна'))
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(refetch).toHaveBeenCalled()
  })
})

describe('report by pharmacist: phone and states', () => {
  it('shows a block per pharmacist instead of the table, and opens it', async () => {
    wide(false)
    show()
    expect(screen.queryByTestId('prep-table')).not.toBeInTheDocument()
    expect(screen.getByTestId('prep-row-Анна')).toHaveTextContent('20 из 30 дней')
    expect(screen.getByTestId('prep-row-Анна')).toHaveTextContent(/Заработал бонусов1\s200\s₸/)
    expect(screen.getByTestId('prep-total')).toHaveTextContent('Итого, фармацевтов: 3')
    expect(screen.getByTestId('prep-total')).toHaveTextContent(/Заработал бонусов4\s200\s₸/)
    expect(screen.getByTestId('prep-how')).toHaveTextContent('Порядок меняется в списке «Сортировка»')
    expect(order()).toEqual(['Анна', 'Болат', 'Гульнар'])
    await userEvent.selectOptions(screen.getByRole('combobox'), 'bonus')
    expect(order()).toEqual(['Гульнар', 'Анна', 'Болат'])
    await userEvent.selectOptions(screen.getByRole('combobox'), 'default')
    expect(order()).toEqual(['Анна', 'Болат', 'Гульнар'])
    await userEvent.click(within(screen.getByTestId('prep-row-Анна')).getByRole('button'))
    expect(screen.getByTestId('prep-events')).toBeInTheDocument()
  })

  it('loading and error keep the dates on the page', () => {
    hooks.usePharmacistReport.mockReturnValue(query({}))
    const { unmount } = show()
    expect(screen.getByText('Собираем отчёт…')).toBeInTheDocument()
    expect(screen.getByTestId('an-from')).toHaveValue('2026-11-25')
    unmount()
    hooks.usePharmacistReport.mockReturnValue(query({ isError: true, error: new Error('x') }))
    show()
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось загрузить отчёт')
  })

  it('says when some days are still being counted', () => {
    hooks.usePharmacistReport.mockReturnValue(query({ data: report({ missingDays: 12 }) }))
    show()
    expect(screen.getByTestId('prep-missing')).toHaveTextContent('дней: 12')
  })

  it('keeps the figures of an older answer when a refresh fails', () => {
    hooks.usePharmacistReport.mockReturnValue(query({ data: report(), isError: true, error: new Error('x') }))
    show()
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByTestId('prep-table')).toBeInTheDocument()
  })
})

describe('by pharmacy, division head and manager', () => {
  it('adds the rows up and names the unknown', () => {
    const groups = groupReport(led, 'division', (id) => id || 'нет')
    expect(groups.map((g) => [g.name, g.pharmacyName, g.people, g.amount, g.receipts])).toEqual([
      ['1', 'Глава Один', 2, 102_000, 13],
      ['нет', '', 1, 1_000, 1],
    ])
    expect(reportTotals(groups)).toMatchObject({ people: 3, amount: 103_000 })
  })

  it.each([true, false])('opens a division down to its pharmacists and back (wide: %s)', async (on) => {
    wide(on)
    hooks.usePharmacistReport.mockReturnValue(query({ data: report({ rows: led }) }))
    show()
    const by = within(screen.getByTestId('prep-by'))
    await userEvent.click(by.getByRole('button', { name: 'Дивизионы' }))
    expect(order()).toEqual(['1', ''])
    expect(screen.getByTestId('prep-row-1')).toHaveTextContent('Глава Один')
    expect(screen.getByTestId('prep-row-1')).toHaveTextContent('фармацевтов: 2')
    expect(screen.getByTestId('prep-total')).toHaveTextContent('Итого, фармацевтов: 3')
    const press = (id: string) => {
      const line = screen.getByTestId(`prep-row-${id}`)
      return userEvent.click(on ? line : within(line).getByRole('button'))
    }
    await press('1')
    expect(order()).toEqual(['Первая А. А.', 'Вторая Б. Б.'])
    await press('Первая А. А.')
    expect(order()).toEqual(['Аптека Анна'])
    await press('Аптека Анна')
    expect(order()).toEqual(['Анна'])
    await userEvent.click(screen.getByRole('button', { name: 'Убрать отбор: Первая А. А.' }))
    expect(order()).toEqual(['Первая А. А.'])
  })
})
