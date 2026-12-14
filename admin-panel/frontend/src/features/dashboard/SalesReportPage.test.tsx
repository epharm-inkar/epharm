import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { useUiStore } from '@/app/store'
import SalesReportPage from './SalesReportPage'
import { salesData } from './salesReport.fixture'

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
  it('shows the three figures with their growth and the days compared with', () => {
    setQuery({ data: salesData() })
    page()
    const kpis = screen.getByTestId('sales-kpis')
    expect(kpis).toHaveTextContent('2 300')
    expect(kpis).toHaveTextContent('было 2 000')
    expect(kpis).toHaveTextContent('+15%')
    expect(screen.getByTestId('sales-compare')).toHaveTextContent('01.12.2026')
  })

  it('draws each city and then each division with its growth', async () => {
    setQuery({ data: salesData() })
    page()
    const amount = screen.getByTestId('sales-chart-amount')
    expect(within(amount).getByTestId('sales-chart-amount-Алматы')).toHaveTextContent('+13,3%')
    expect(within(amount).getByTestId('sales-chart-amount-none')).toHaveTextContent('Город не указан')
    expect(within(amount).getByTestId('sales-chart-amount-none')).toHaveTextContent('—')
    await userEvent.click(within(screen.getByTestId('sales-chart-by')).getByRole('button', { name: 'Дивизионы' }))
    expect(within(amount).getByTestId('sales-chart-amount-6')).toHaveTextContent('Дивизион 6')
    expect(within(amount).getByTestId('sales-chart-amount-6')).toHaveTextContent('+20%')
    expect(within(screen.getByTestId('sales-chart-tipAmount')).getByTestId('sales-chart-tipAmount-10')).toHaveTextContent('+100%')
  })

  it('lists pharmacists, opens a division into pharmacies and sorts by a heading in three clicks', async () => {
    setQuery({ data: salesData() })
    page()
    expect(names()).toEqual(['Анна', 'Болат', 'Вера'])
    expect(screen.getByTestId('sales-total')).toHaveTextContent('2 300')
    expect(screen.getByTestId('sales-unknown')).toHaveTextContent('300')
    const list = screen.getByTestId('sales-list')
    await userEvent.click(within(screen.getByTestId('sales-by')).getByRole('button', { name: 'Дивизионы' }))
    await userEvent.click(within(list).getByRole('button', { name: 'Открыть: Дивизион 6' }))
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
