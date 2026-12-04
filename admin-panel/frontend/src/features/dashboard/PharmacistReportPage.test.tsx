import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { useUiStore } from '@/app/store'
import type { PharmacistEventsDto, PharmacistReportDto, PharmacistReportRowDto } from '@/lib/api-types'
import PharmacistReportPage from './PharmacistReportPage'
import { filterReport, nextSort, reportTotals, sortReport } from './pharmacistReport'
import { fmtElapsed } from './eventTime'

const hooks = vi.hoisted(() => ({ usePharmacistReport: vi.fn(), usePharmacistEvents: vi.fn() }))
vi.mock('@/lib/queries/dashboard', () => hooks)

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
  ...over,
})
const rows = [
  row('Анна', { activeDays: 20, receipts: 10, packs: 30.5, amount: 90_000, promoPacks: 2, promoAmount: 5_000, shown: 40, accepted: 1 }),
  row('Болат', { activeDays: 5, receipts: 3, packs: 4, amount: 12_000, shown: 2, accepted: 2, city: 'Астана' }),
  row('Вера', { activeDays: 1 }),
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
  it('sorts, filters and adds up', () => {
    expect(sortReport(rows, { by: 'accepted', desc: true }).map((r) => r.id)).toEqual(['Болат', 'Анна', 'Вера'])
    expect(sortReport(rows, { by: 'amount', desc: false }).map((r) => r.id)).toEqual(['Вера', 'Болат', 'Анна'])
    expect(sortReport(rows, { by: 'name', desc: true }).map((r) => r.id)).toEqual(['Вера', 'Болат', 'Анна'])
    expect(filterReport(rows, 'shown', '').map((r) => r.id)).toEqual(['Анна', 'Болат'])
    expect(filterReport(rows, 'all', ' астана ').map((r) => r.id)).toEqual(['Болат'])
    expect(nextSort({ by: 'amount', desc: true }, 'amount')).toEqual({ by: 'amount', desc: false })
    expect(nextSort({ by: 'amount', desc: true }, 'name')).toEqual({ by: 'name', desc: false })
    expect(reportTotals(rows)).toMatchObject({ people: 2, promoPeople: 1, packs: 34.5, amount: 102_000, shown: 42, accepted: 3 })
    expect([fmtElapsed(40), fmtElapsed(120), fmtElapsed(125), fmtElapsed(3780)]).toEqual(['40 сек', '2 мин', '2 мин 5 сек', '1 ч 3 мин'])
  })

  it('shows every column, names the rule of «принято» and sorts by a header', async () => {
    show()
    const table = screen.getByTestId('prep-table')
    expect(within(table).getByText('(в том же чеке, без лимита времени)')).toBeInTheDocument()
    expect(order()).toEqual(['Болат', 'Анна', 'Вера'])
    const cells = within(screen.getByTestId('prep-row-Анна')).getAllByRole('cell').map((c) => c.textContent?.replace(/\s/g, ' '))
    expect(cells.slice(2, 9)).toEqual(['20', '30,5', '90 000 ₸', '2', '5 000 ₸', '40', '1'])
    await userEvent.click(screen.getByTestId('prep-sort-amount'))
    expect(order()).toEqual(['Анна', 'Болат', 'Вера'])
    expect(within(table).getAllByRole('columnheader')[4]).toHaveAttribute('aria-sort', 'descending')
    expect(screen.getByTestId('prep-rules')).toHaveTextContent('03.11.2026 - 02.12.2026')
    expect(screen.getByTestId('prep-unknown')).toHaveTextContent('чеков 7')
  })

  it('filters by accepted and by search, and says when nobody is found', async () => {
    show()
    await userEvent.click(screen.getByTestId('prep-filter-accepted'))
    expect(order()).toEqual(['Болат', 'Анна'])
    await userEvent.type(screen.getByTestId('prep-search'), 'нет такого')
    expect(screen.getByText(/Никого не нашли/)).toBeInTheDocument()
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
    await userEvent.selectOptions(screen.getByRole('combobox'), 'amount')
    expect(order()).toEqual(['Анна', 'Болат', 'Вера'])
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
