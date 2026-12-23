import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { useUiStore } from '@/app/store'
import SalesReportPage from './SalesReportPage'
import { networkData, reliableData, salesData } from './salesReport.fixture'

const hooks = vi.hoisted(() => ({ useSalesReport: vi.fn() }))
vi.mock('@/lib/queries/dashboard', () => hooks)

const setQuery = (over: object) =>
  hooks.useSalesReport.mockReturnValue({
    data: undefined,
    isError: false,
    error: null,
    isFetching: false,
    refetch: vi.fn(),
    ...over,
  })
const page = () =>
  render(
    <MemoryRouter initialEntries={['/dashboard/sales?from=2026-12-08&to=2026-12-14']}>
      <SalesReportPage />
    </MemoryRouter>,
  )
const names = () =>
  within(screen.getByTestId('sales-table'))
    .getAllByRole('row')
    .slice(2)
    .map((r) => within(r).getAllByRole('cell')[1].firstElementChild?.textContent)

beforeEach(() => {
  vi.clearAllMocks()
  useUiStore.setState({ language: 'ru' })
})

describe('SalesReportPage', () => {
  it('without Standard-N shows ePharm figures and no growth, and says why', () => {
    setQuery({ data: salesData() })
    page()
    const kpis = screen.getByTestId('sales-kpis')
    expect(kpis).toHaveTextContent('2 300')
    expect(kpis).not.toHaveTextContent('+15%')
    expect(kpis).toHaveTextContent('прирост не считаем')
    expect(screen.getByTestId('sales-source')).toHaveTextContent('Данные Стандарт-Н за эти дни ещё не загружены')
  })

  it('counts sales, promo and receipts on the whole network with an honest growth', () => {
    setQuery({ data: networkData() })
    page()
    const kpis = screen.getByTestId('sales-kpis')
    // 5 000 + 3 000 + 2 000 against 4 000 + 3 000 + 1 000: +25%; promo 1 500 against 1 300: +15,4%.
    expect(kpis).toHaveTextContent('10 000')
    expect(kpis).toHaveTextContent('было 8 000')
    expect(kpis).toHaveTextContent('+25%')
    expect(kpis).toHaveTextContent('+15,4%')
    const source = screen.getByTestId('sales-source')
    expect(source).toHaveTextContent('вся сеть по Стандарт-Н')
    expect(source).toHaveTextContent('80%')
    expect(source).toHaveTextContent('40%')
    // ePharm saw 40% before and 80% now: the tips carry no growth.
    expect(source).toHaveTextContent('Прирост по подсказкам и в таблице по фармацевтам не показываем')
    const amount = screen.getByTestId('sales-chart-amount')
    expect(within(amount).getByTestId('sales-chart-amount-Алматы')).toHaveTextContent('+14,3%')
    expect(within(amount).getByTestId('sales-chart-amount-Астана')).toHaveTextContent('+100%')
  })

  it('shows no network growth while Standard-N is still loading', () => {
    setQuery({ data: networkData(false) })
    page()
    expect(screen.getByTestId('sales-kpis')).toHaveTextContent('10 000')
    expect(screen.getByTestId('sales-kpis')).not.toHaveTextContent('+25%')
    expect(screen.getByTestId('sales-source')).toHaveTextContent('готово 8 из 12 дней')
  })

  it('draws each city and then each division; ePharm growth only when ePharm saw nearly every receipt', async () => {
    setQuery({ data: reliableData() })
    page()
    const amount = screen.getByTestId('sales-chart-amount')
    expect(within(amount).getByTestId('sales-chart-amount-Алматы')).toHaveTextContent('1 700')
    expect(within(amount).getByTestId('sales-chart-amount-none')).toHaveTextContent('Город не указан')
    await userEvent.click(within(screen.getByTestId('sales-chart-by')).getByRole('button', { name: 'Дивизионы' }))
    expect(within(amount).getByTestId('sales-chart-amount-6')).toHaveTextContent('Дивизион 6')
    expect(within(screen.getByTestId('sales-chart-tipAmount')).getByTestId('sales-chart-tipAmount-10')).toHaveTextContent('+100%')
  })

  it('lists pharmacists, opens a division into pharmacies and sorts by a heading in three clicks', async () => {
    setQuery({ data: reliableData() })
    page()
    expect(names()).toEqual(['Анна', 'Болат', 'Вера'])
    expect(screen.getByTestId('sales-total')).toHaveTextContent('2 300')
    expect(screen.getByTestId('sales-unknown')).toHaveTextContent('300')
    const list = screen.getByTestId('sales-list')
    await userEvent.click(within(screen.getByTestId('sales-by')).getByRole('button', { name: 'Дивизионы' }))
    await userEvent.click(within(list).getByRole('button', { name: 'Открыть: Дивизион 6' }))
    expect(names()).toEqual(['Первая А. А.'])
    await userEvent.click(within(list).getByRole('button', { name: 'Открыть: Первая А. А.' }))
    expect(names()).toEqual(['Аптека Абая', 'Аптека Кокшетау'])
    expect(screen.getByTestId('sales-total')).toHaveTextContent('1 800')
    const heading = () => screen.getByTestId('sales-sort-amountGrowth').closest('th')
    await userEvent.click(screen.getByTestId('sales-sort-amountGrowth'))
    expect(heading()).toHaveAttribute('aria-sort', 'descending')
    expect(names()).toEqual(['Аптека Абая', 'Аптека Кокшетау'])
    await userEvent.click(screen.getByTestId('sales-sort-amountGrowth'))
    expect(heading()).toHaveAttribute('aria-sort', 'ascending')
    expect(names()).toEqual(['Аптека Кокшетау', 'Аптека Абая'])
    await userEvent.click(screen.getByTestId('sales-sort-amountGrowth'))
    expect(heading()).toHaveAttribute('aria-sort', 'none')
  })

  it('says when days are still being computed, and shows an error with a retry', async () => {
    setQuery({ data: { ...salesData(), missingDays: 2 } })
    const view = page()
    expect(screen.getByTestId('sales-missing')).toHaveTextContent('выбранный период: 2')
    view.unmount()
    const refetch = vi.fn()
    setQuery({ isError: true, error: new Error('boom'), refetch })
    page()
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось посчитать продажи')
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(refetch).toHaveBeenCalled()
  })
})
