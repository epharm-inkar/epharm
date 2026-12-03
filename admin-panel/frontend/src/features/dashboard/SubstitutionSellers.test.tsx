import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useUiStore } from '@/app/store'
import type { SubstitutionSellerDto, SubstitutionSellersDto } from '@/lib/api-types'
import { SubstitutionSellers } from './SubstitutionSellers'
import { sortSellers } from './substitutionSellers.sort'

const hooks = vi.hoisted(() => ({ useSubstitutionSellers: vi.fn() }))
vi.mock('@/lib/queries/dashboard', () => hooks)

const row = (id: string, shown: number, done: number): SubstitutionSellerDto => ({
  id,
  name: id,
  pharmacy: `Аптека ${id}`,
  city: 'Алматы',
  shown,
  done,
  amount: done * 1500,
})
const rows = [row('Много', 40, 2), row('Одна', 1, 1), row('Доля', 10, 1), row('Ноль', 90, 0)]
const data = (over: Partial<SubstitutionSellersDto> = {}): SubstitutionSellersDto => ({
  shown: 150,
  done: 5,
  amount: 7500,
  unknownShown: 9,
  unknownDone: 1,
  rows,
  ...over,
})
const refetch = vi.fn()
const setQuery = (over: object) =>
  hooks.useSubstitutionSellers.mockReturnValue({
    data: undefined,
    isError: false,
    error: null,
    isFetching: false,
    refetch,
    ...over,
  })
const period = { from: '2026-11-25', to: '2026-12-02' }
const order = () =>
  within(screen.getByTestId('an-subst-table'))
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[1].querySelector('div')?.textContent)

beforeEach(() => {
  vi.clearAllMocks()
  useUiStore.setState({ language: 'ru' })
})

describe('SubstitutionSellers', () => {
  it('sorts by substitutions done, by share only with enough offers, and by offers nobody used', () => {
    const ids = (sort: 'done' | 'share' | 'unused') => sortSellers(rows, sort).map((r) => r.id)
    expect(ids('done')).toEqual(['Много', 'Одна', 'Доля', 'Ноль'])
    expect(ids('share')).toEqual(['Доля', 'Много', 'Ноль'])
    expect(ids('unused')).toEqual(['Ноль'])
  })

  it('shows totals, the ranking and the unknown sellers, and switches the order', async () => {
    setQuery({ data: data() })
    render(<SubstitutionSellers period={period} />)
    const kpis = screen.getByTestId('an-subst-kpis')
    expect(kpis).toHaveTextContent('150')
    expect(kpis).toHaveTextContent('3,3%')
    expect(kpis).toHaveTextContent('из 4')
    expect(order()).toEqual(['Много', 'Одна', 'Доля', 'Ноль'])
    expect(screen.getByTestId('an-subst-row-Много')).toHaveTextContent('5%')
    expect(screen.getByTestId('an-subst-rule')).toHaveTextContent('предложено 9, сделано 1')
    await userEvent.click(screen.getByTestId('an-subst-sort-share'))
    expect(order()).toEqual(['Доля', 'Много', 'Ноль'])
    await userEvent.type(screen.getByTestId('an-subst-search'), 'ноль')
    expect(order()).toEqual(['Ноль'])
    expect(hooks.useSubstitutionSellers).toHaveBeenCalledWith(period)
  })

  it('pages a long list and goes back to the first page on a new order', async () => {
    setQuery({ data: data({ rows: Array.from({ length: 45 }, (_, i) => row(`p${i}`, 50 - i, 1)) }) })
    render(<SubstitutionSellers period={period} />)
    await userEvent.click(screen.getByRole('button', { name: 'Следующая страница' }))
    expect(screen.getByTestId('an-subst-page')).toHaveTextContent('2')
    expect(order()).toHaveLength(20)
    await userEvent.click(screen.getByTestId('an-subst-sort-done'))
    expect(screen.getByTestId('an-subst-page')).toHaveTextContent('1')
  })

  it('survives an empty period and offers a retry on failure', async () => {
    setQuery({ data: data({ shown: 0, done: 0, amount: 0, unknownShown: 0, unknownDone: 0, rows: [] }) })
    const view = render(<SubstitutionSellers period={period} />)
    expect(screen.getByTestId('an-subst-kpis')).toHaveTextContent('0%')
    view.unmount()
    setQuery({ isError: true, error: new Error('нет связи') })
    render(<SubstitutionSellers period={period} />)
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(refetch).toHaveBeenCalled()
  })
})
