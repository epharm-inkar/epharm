import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useUiStore } from '@/app/store'
import type { SubstitutionSellersDto } from '@/lib/api-types'
import { SubstitutionSellers } from './SubstitutionSellers'
import { groupRows, totals } from './substitutionGroups'
import { sortSellers } from './substitutionSellers.sort'

const hooks = vi.hoisted(() => ({ useSubstitutionSellers: vi.fn() }))
vi.mock('@/lib/queries/dashboard', () => hooks)

const cell = (sellerId: string, pharmacyId: string, shown: number, done: number) => ({
  sellerId,
  pharmacyId,
  shown,
  done,
  amount: done * 1500,
})
const pharmacy = (id: string, city: string, division: number | null, director = '', manager?: string) => ({
  id,
  name: `Аптека ${id}`,
  city,
  division,
  director,
  manager,
})
/** Анна sells in two pharmacies of division 6; one tip in «Абая» has no seller. «Склад» has neither city nor division. */
const data = (over: Partial<SubstitutionSellersDto> = {}): SubstitutionSellersDto => ({
  shown: 150,
  done: 5,
  amount: 7500,
  cells: [
    cell('', 'Абая', 9, 1),
    cell('a', 'Абая', 30, 2),
    cell('a', 'Кокшетау', 10, 0),
    cell('b', 'Абая', 1, 1),
    cell('c', 'Степная', 10, 1),
    cell('d', 'Склад', 90, 0),
  ],
  sellers: [
    { id: 'a', name: 'Анна' },
    { id: 'b', name: 'Болат' },
    { id: 'c', name: 'Вера' },
    { id: 'd', name: 'Галия' },
  ],
  pharmacies: [
    pharmacy('Абая', 'Алматы', 6, 'Директор Шесть', 'Первая А. А.'),
    pharmacy('Кокшетау', 'Кокшетау', 6, 'Директор Шесть', 'Вторая Б. Б.'),
    pharmacy('Степная', 'Алматы', 10, 'Директор Десять', 'Третья В. В.'),
    pharmacy('Склад', '', null),
  ],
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
    .map((r) => within(r).getAllByRole('cell')[1].firstElementChild?.textContent)
const tab = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  useUiStore.setState({ language: 'ru' })
})

describe('substitution groups', () => {
  it('adds the tips up by pharmacist, pharmacy, city and division', () => {
    const by = (dimension: Parameters<typeof groupRows>[1]) =>
      Object.fromEntries(groupRows(data(), dimension, []).map((r) => [r.id, [r.shown, r.done, r.sellersDone, r.sellers]]))
    expect(by('seller')).toEqual({ a: [40, 2, 1, 1], b: [1, 1, 1, 1], c: [10, 1, 1, 1], d: [90, 0, 0, 1] })
    expect(by('pharmacy')['Абая']).toEqual([40, 4, 2, 2])
    expect(by('city')).toMatchObject({ Алматы: [50, 5, 3, 3], '': [90, 0, 0, 1] })
    expect(by('division')).toMatchObject({ '6': [50, 4, 2, 2], '10': [10, 1, 1, 1], '': [90, 0, 0, 1] })
    const sum = (d: Parameters<typeof groupRows>[1]) => groupRows(data(), d, []).reduce((s, r) => s + r.shown, 0)
    expect([sum('pharmacy'), sum('city'), sum('division')]).toEqual([150, 150, 150])
    expect(sum('seller')).toBe(141)
  })

  it('keeps a city inside the chosen division', () => {
    const places = [{ place: 'division' as const, id: '6' }, { place: 'city' as const, id: 'Алматы' }]
    expect(groupRows(data(), 'pharmacy', places).map((r) => r.id)).toEqual(['Абая'])
    expect(totals(data(), places)).toMatchObject({ shown: 40, done: 4, sellers: 2, unknownShown: 9 })
  })

  it('sorts by done, by share only with enough offers, and by offers nobody used', () => {
    const ids = (sort: 'done' | 'share' | 'unused') => sortSellers(groupRows(data(), 'seller', []), sort).map((r) => r.id)
    expect(ids('done')).toEqual(['a', 'b', 'c', 'd'])
    expect(ids('share')).toEqual(['c', 'a', 'd'])
    expect(ids('unused')).toEqual(['d'])
  })
})

describe('SubstitutionSellers', () => {
  it('shows totals, pharmacists and the tips without a seller', async () => {
    setQuery({ data: data() })
    render(<SubstitutionSellers period={period} />)
    const kpis = screen.getByTestId('an-subst-kpis')
    expect(kpis).toHaveTextContent('150')
    expect(kpis).toHaveTextContent('3,3%')
    expect(kpis).toHaveTextContent('из 4')
    expect(order()).toEqual(['Анна', 'Болат', 'Вера', 'Галия'])
    expect(screen.getByTestId('an-subst-row-a')).toHaveTextContent('Аптека Абая')
    expect(screen.getByTestId('an-subst-rule')).toHaveTextContent('предложено 9, сделано 1')
    await userEvent.type(screen.getByTestId('an-subst-search'), 'степная')
    expect(order()).toEqual(['Вера'])
    expect(hooks.useSubstitutionSellers).toHaveBeenCalledWith(period)
  })

  it('switches to pharmacies, cities and divisions and names the unknown ones', async () => {
    setQuery({ data: data() })
    render(<SubstitutionSellers period={period} />)
    await tab('Аптеки')
    expect(order()).toEqual(['Аптека Абая', 'Аптека Степная', 'Аптека Склад', 'Аптека Кокшетау'])
    await tab('Города')
    expect(order()).toEqual(['Алматы', 'Город не указан', 'Кокшетау'])
    expect(screen.getByTestId('an-subst-row-Алматы')).toHaveTextContent('3 из 3')
    await tab('Дивизионы')
    expect(order()).toEqual(['Дивизион 6', 'Дивизион 10', 'Дивизион не указан'])
    expect(screen.getByTestId('an-subst-row-6')).toHaveTextContent('Директор Шесть')
    await tab('МАС')
    expect(order()).toContain('МАС не указан')
  })

  it('opens a division, then its pharmacy, and goes back', async () => {
    setQuery({ data: data() })
    render(<SubstitutionSellers period={period} />)
    await tab('Дивизионы')
    await tab('Открыть: Дивизион 6')
    expect(order()).toEqual(['Первая А. А.', 'Вторая Б. Б.'])
    expect(screen.getByTestId('an-subst-row-Первая А. А.')).toHaveTextContent('Директор Шесть')
    expect(screen.getByTestId('an-subst-kpis')).toHaveTextContent('50')
    await tab('Открыть: Первая А. А.')
    expect(order()).toEqual(['Аптека Абая'])
    await tab('Открыть: Аптека Абая')
    expect(order()).toEqual(['Анна', 'Болат'])
    expect(screen.getByTestId('an-subst-row-a')).toHaveTextContent('30')
    await tab('Убрать отбор: Аптека Абая')
    await tab('Убрать отбор: Первая А. А.')
    expect(order()).toEqual(['Первая А. А.', 'Вторая Б. Б.'])
    await tab('Убрать отбор: Дивизион 6')
    expect(screen.queryByTestId('an-subst-places')).toBeNull()
    expect(order()).toHaveLength(3)
  })

  it('pages a long list and goes back to the first page on a new order', async () => {
    const ids = Array.from({ length: 45 }, (_, i) => `p${String(i).padStart(2, '0')}`)
    setQuery({
      data: data({
        cells: ids.map((id, i) => cell(id, 'Абая', 50 - i, 1)),
        sellers: ids.map((id) => ({ id, name: id })),
      }),
    })
    render(<SubstitutionSellers period={period} />)
    await userEvent.click(screen.getByRole('button', { name: 'Следующая страница' }))
    expect(screen.getByTestId('an-subst-page')).toHaveTextContent('2')
    expect(order()).toHaveLength(20)
    await userEvent.click(screen.getByTestId('an-subst-sort-done'))
    expect(screen.getByTestId('an-subst-page')).toHaveTextContent('1')
  })

  it('survives an empty period and offers a retry on failure', async () => {
    setQuery({ data: data({ shown: 0, done: 0, amount: 0, cells: [], sellers: [], pharmacies: [] }) })
    const view = render(<SubstitutionSellers period={period} />)
    expect(screen.getByTestId('an-subst-kpis')).toHaveTextContent('0%')
    view.unmount()
    setQuery({ isError: true, error: new Error('нет связи') })
    render(<SubstitutionSellers period={period} />)
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(refetch).toHaveBeenCalled()
  })
})
