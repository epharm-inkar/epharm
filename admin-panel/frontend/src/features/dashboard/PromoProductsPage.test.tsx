import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { useUiStore } from '@/app/store'
import type { PromoOfferStatDto, PromoProductRowDto, PromoProductsReportDto } from '@/lib/api-types'
import PromoProductsPage from './PromoProductsPage'
import {
  bestOffers,
  bestSellers,
  conversion,
  nextPromoSort,
  promoTotals,
  searchPromo,
  sortPromo,
  trendOf,
  worstSellers,
} from './promoProductsReport'

const hooks = vi.hoisted(() => ({ usePromoProductsReport: vi.fn() }))
vi.mock('@/lib/queries/dashboard', () => hooks)

const offer = (ruleId: string, over: Partial<PromoOfferStatDto> = {}): PromoOfferStatDto => ({
  ruleId,
  kind: 'substitution',
  trigger: `Товар ${ruleId}`,
  status: 'active',
  shown: 0,
  done: 0,
  amount: 0,
  ...over,
})
const row = (id: string, over: Partial<PromoProductRowDto> = {}): PromoProductRowDto => ({
  id,
  title: id,
  productName: '',
  brand: 'Jadran',
  image: null,
  bonus: 0,
  receipts: 0,
  packs: 0,
  amount: 0,
  pharmacies: 0,
  prevPacks: 0,
  prevAmount: 0,
  shown: 0,
  done: 0,
  doneAmount: 0,
  offers: [],
  ...over,
})
const rows = [
  row('Аквамарис', {
    receipts: 30, packs: 40, amount: 90_000, pharmacies: 12, prevPacks: 20, bonus: 150, shown: 10, done: 4,
    offers: [
      offer('r1', { trigger: 'Линекс', shown: 8, done: 3, amount: 5_400 }),
      offer('r2', { kind: 'crosssell', trigger: 'Насморк', status: 'draft', shown: 2, done: 1 }),
    ],
  }),
  row('Бинт', { receipts: 3, packs: 3, amount: 3_000, pharmacies: 2, prevPacks: 6, brand: 'Hartmann' }),
  row('Вода', { receipts: 1, packs: 1, amount: 500, pharmacies: 1 }),
  row('Гель'),
]
const report = (over: Partial<PromoProductsReportDto> = {}): PromoProductsReportDto => ({
  from: '2026-11-29',
  to: '2026-12-05',
  prevFrom: '2026-11-22',
  prevTo: '2026-11-28',
  missingDays: 0,
  prevMissingDays: 0,
  rows,
  ...over,
})
const query = (over: object) => ({ data: undefined, isError: false, error: null, isFetching: false, refetch: vi.fn(), ...over })
const show = () =>
  render(
    <MemoryRouter initialEntries={['/dashboard/promo-products?from=2026-11-29&to=2026-12-05']}>
      <PromoProductsPage />
    </MemoryRouter>,
  )
const order = () =>
  within(screen.getByTestId('pp-table'))
    .getAllByTestId(/^pp-row-/)
    .map((el) => el.getAttribute('data-testid')?.replace('pp-row-', ''))
const wide = (on: boolean) =>
  vi.stubGlobal('matchMedia', () => ({ matches: on, addEventListener: vi.fn(), removeEventListener: vi.fn() }))

beforeEach(() => {
  useUiStore.setState({ language: 'ru' })
  hooks.usePromoProductsReport.mockReturnValue(query({ data: report() }))
  wide(true)
})
afterEach(() => vi.unstubAllGlobals())

describe('report by promo product: figures', () => {
  it('sorts by the sum of sales until a column is chosen, cycles a column and searches', () => {
    expect(sortPromo(rows, null).map((r) => r.id)).toEqual(['Аквамарис', 'Бинт', 'Вода', 'Гель'])
    // The trend sorts by the difference in packs: Бинт fell by three.
    expect(sortPromo(rows, { by: 'trend', dir: 'desc' }).map((r) => r.id)).toEqual(['Аквамарис', 'Вода', 'Гель', 'Бинт'])
    expect(sortPromo(rows, { by: 'title', dir: 'desc' }).map((r) => r.id)).toEqual(['Гель', 'Вода', 'Бинт', 'Аквамарис'])
    expect(nextPromoSort(null, 'packs')).toEqual({ by: 'packs', dir: 'desc' })
    expect(nextPromoSort({ by: 'packs', dir: 'desc' }, 'packs')).toEqual({ by: 'packs', dir: 'asc' })
    expect(nextPromoSort({ by: 'packs', dir: 'asc' }, 'packs')).toBeNull()
    expect(nextPromoSort(null, 'title')).toEqual({ by: 'title', dir: 'asc' })
    expect(searchPromo(rows, 'hartm').map((r) => r.id)).toEqual(['Бинт'])
  })

  it('adds up, says the trend and picks the best and the worst', () => {
    expect(promoTotals(rows)).toMatchObject({ products: 4, unsold: 1, packs: 44, amount: 93_500, receipts: 34, shown: 10, done: 4 })
    expect(trendOf(rows[0], true)).toEqual({ kind: 'pct', pct: 100 })
    expect(trendOf(rows[1], true)).toEqual({ kind: 'pct', pct: -50 })
    expect(trendOf(rows[2], true)).toEqual({ kind: 'new' })
    expect(trendOf(rows[3], true)).toEqual({ kind: 'none' })
    expect(trendOf(rows[0], false)).toEqual({ kind: 'none' })
    expect(bestSellers(rows).map((r) => r.id)).toEqual(['Аквамарис', 'Бинт', 'Вода'])
    expect(worstSellers(rows, 2).map((r) => r.id)).toEqual(['Гель', 'Вода'])
    expect(bestOffers(rows).map((o) => o.offer.ruleId)).toEqual(['r1', 'r2'])
    expect(conversion(8, 3)).toBe(38)
    expect(conversion(0, 0)).toBeNull()
  })
})

describe('report by promo product: page', () => {
  it('shows the best, the worst, the tips that work and the table with «Итого»', () => {
    show()
    expect(within(screen.getByTestId('pp-best')).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByTestId('pp-worst')).toHaveTextContent('Сначала товары без единой продажи: таких 1 из 4.')
    expect(within(screen.getByTestId('pp-worst')).getAllByRole('listitem')[0]).toHaveTextContent('Гель')
    expect(screen.getByTestId('pp-offers-best')).toHaveTextContent('замена вместо «Линекс»: показано 8, 38%')
    expect(screen.getByTestId('pp-total')).toHaveTextContent('Итого, товаров: 4')
    expect(screen.getByTestId('pp-total')).toHaveTextContent('93 500 ₸')
    expect(order()).toEqual(['Аквамарис', 'Бинт', 'Вода', 'Гель'])
    expect(screen.getByTestId('pp-row-Аквамарис')).toHaveTextContent('↑ +100%')
    expect(screen.getByTestId('pp-row-Бинт')).toHaveTextContent('↓ -50%')
    expect(screen.getByTestId('pp-row-Вода')).toHaveTextContent('раньше не продавался')
    expect(screen.getByTestId('pp-count')).toHaveTextContent('Товаров в списке: 4. Из них без единой продажи за эти даты: 1')
  })

  it('a heading sorts, the second click turns it around, the third gives the own order back', async () => {
    const user = userEvent.setup()
    show()
    await user.click(screen.getByTestId('pp-sort-packs'))
    expect(screen.getByTestId('pp-sort-packs').closest('th')).toHaveAttribute('aria-sort', 'descending')
    await user.click(screen.getByTestId('pp-sort-packs'))
    expect(order()).toEqual(['Гель', 'Вода', 'Бинт', 'Аквамарис'])
    await user.click(screen.getByTestId('pp-sort-packs'))
    expect(screen.getByTestId('pp-sort-packs').closest('th')).toHaveAttribute('aria-sort', 'none')
    expect(order()).toEqual(['Аквамарис', 'Бинт', 'Вода', 'Гель'])
  })

  it('a row opens into its substitutions and cross-sells; a product without them says so', async () => {
    const user = userEvent.setup()
    show()
    await user.click(screen.getByTestId('pp-row-Аквамарис'))
    const open = screen.getByTestId('pp-offers-Аквамарис')
    expect(open).toHaveTextContent('Бонус фармацевту: 150 ₸ за упаковку')
    expect(within(open).getByRole('region', { name: 'Замены' })).toHaveTextContent('Линекс')
    expect(within(open).getByTestId('pp-offer-r1')).toHaveTextContent('продано по подсказке 3 (38%)')
    expect(within(open).getByRole('region', { name: 'Допродажи' })).toHaveTextContent('Насморкчерновик')
    expect(within(open).getByRole('link', { name: 'Открыть промо' })).toHaveAttribute('href', '/promo/%D0%90%D0%BA%D0%B2%D0%B0%D0%BC%D0%B0%D1%80%D0%B8%D1%81')
    await user.click(screen.getByTestId('pp-row-Бинт'))
    expect(screen.queryByTestId('pp-offers-Аквамарис')).toBeNull()
    expect(screen.getByTestId('pp-offers-none')).toHaveTextContent('нет замен и допродаж')
  })

  it('a product picked in the lists opens in the table, also from a search', async () => {
    const user = userEvent.setup()
    show()
    await user.type(screen.getByTestId('pp-search'), 'Бинт')
    expect(order()).toEqual(['Бинт'])
    await user.click(within(screen.getByTestId('pp-best')).getByText('Аквамарис'))
    expect(screen.getByTestId('pp-search')).toHaveValue('')
    expect(screen.getByTestId('pp-offers-Аквамарис')).toBeInTheDocument()
  })

  it('hides the trend while the days before are computed and says what is missing', () => {
    hooks.usePromoProductsReport.mockReturnValue(query({ data: report({ missingDays: 2, prevMissingDays: 3 }) }))
    show()
    expect(screen.getByTestId('pp-missing')).toHaveTextContent('не готово дней: 2')
    expect(screen.queryAllByTestId('pp-trend')).toHaveLength(0)
    expect(screen.getByTestId('pp-rules')).toHaveTextContent('«К прошлым дням» пока не показываем')
  })

  it('on a phone every product is a block with its figures', async () => {
    wide(false)
    const user = userEvent.setup()
    show()
    expect(screen.queryByTestId('pp-table')).toBeNull()
    const list = screen.getByTestId('pp-list')
    expect(within(list).getByTestId('pp-row-Аквамарис')).toHaveTextContent('30 чеков')
    await user.click(within(screen.getByTestId('pp-row-Аквамарис')).getAllByRole('button')[0])
    expect(screen.getByTestId('pp-offers-Аквамарис')).toBeInTheDocument()
  })

  it('says when the report did not load and offers to retry', async () => {
    const refetch = vi.fn()
    hooks.usePromoProductsReport.mockReturnValue(query({ isError: true, error: new Error('boom'), refetch }))
    const user = userEvent.setup()
    show()
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось загрузить отчёт')
    await user.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('with no active promo says so', () => {
    hooks.usePromoProductsReport.mockReturnValue(query({ data: report({ rows: [] }) }))
    show()
    expect(screen.getByText('Активных промо в админке нет')).toBeInTheDocument()
  })
})
