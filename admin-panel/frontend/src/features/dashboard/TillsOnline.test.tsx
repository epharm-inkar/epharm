import { describe, expect, it, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useUiStore } from '@/app/store'
import type { TillPresenceDto } from '@/lib/api-types'
import { TillsOnline } from './TillsOnline'
import { addDays, almatyToday } from './analyticsPeriod'

const hooks = vi.hoisted(() => ({ useTillPresence: vi.fn() }))
vi.mock('@/lib/queries/dashboard', () => hooks)

const today = almatyToday()
const yesterday = addDays(today, -1)
const data = (over: Partial<TillPresenceDto> = {}): TillPresenceDto => ({
  onlineNow: 541,
  pharmaciesNow: 447,
  activePharmacies: 536,
  daily: [
    { date: yesterday, tills: 553, pharmacies: 453, activePharmacies: 536, exact: false },
    { date: today, tills: 560, pharmacies: 455, activePharmacies: 536, exact: true },
  ],
  ...over,
})
const refetch = vi.fn()
const setQuery = (over: object) =>
  hooks.useTillPresence.mockReturnValue({ data: undefined, isError: false, error: null, isFetching: false, refetch, ...over })
const period = { from: yesterday, to: today }

beforeEach(() => {
  vi.clearAllMocks()
  useUiStore.setState({ language: 'ru' })
})

describe('TillsOnline', () => {
  it('shows tills now, today and the share of pharmacies, with two charts by day', () => {
    setQuery({ data: data() })
    render(<TillsOnline period={period} />)
    const kpis = screen.getByTestId('an-tills-kpis')
    expect(kpis).toHaveTextContent('541')
    expect(kpis).toHaveTextContent('560')
    expect(kpis).toHaveTextContent('84,9%')
    expect(kpis).toHaveTextContent('455 из 536 аптек')
    expect(screen.getAllByRole('img')).toHaveLength(2)
    expect(screen.getByTestId('an-tills-rule')).toHaveTextContent('мониторинга')
    expect(screen.getByTestId('an-tills-rule')).toHaveTextContent('Сегодняшний день ещё идёт')
    expect(hooks.useTillPresence).toHaveBeenCalledWith(period)
  })

  it('names the last day when the period ends before today and drops the history note when every day is exact', () => {
    setQuery({
      data: data({ daily: [{ date: yesterday, tills: 553, pharmacies: 453, activePharmacies: 536, exact: true }] }),
    })
    render(<TillsOnline period={{ from: yesterday, to: yesterday }} />)
    expect(screen.getByText('Касс выходили в последний день')).toBeInTheDocument()
    expect(screen.getByTestId('an-tills-few')).toBeInTheDocument()
    expect(screen.getByTestId('an-tills-rule')).not.toHaveTextContent('мониторинга')
  })

  it('survives a period without data and a network without pharmacies', () => {
    setQuery({ data: data({ activePharmacies: 0, daily: [] }) })
    render(<TillsOnline period={period} />)
    expect(screen.getByTestId('an-tills-kpis')).toHaveTextContent('нет данных')
  })

  it('offers a retry when the request fails', async () => {
    setQuery({ isError: true, error: new Error('нет связи') })
    render(<TillsOnline period={period} />)
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(refetch).toHaveBeenCalled()
  })
})
