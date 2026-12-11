import { describe, expect, it, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useUiStore } from '@/app/store'
import type { TillPresenceDto } from '@/lib/api-types'
import { TillsOnline } from './TillsOnline'
import { addDays, almatyToday } from './analyticsPeriod'

const hooks = vi.hoisted(() => ({
  useTillPresence: vi.fn(),
  useStandardNCoverage: vi.fn(() => ({ data: [] })),
  useStandardNTills: vi.fn(() => ({ data: undefined, isError: false })),
}))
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

const snRow = (date: string, over: object = {}) => ({
  date,
  snPharmacies: 491,
  coveredPharmacies: 465,
  snReceipts: 45115,
  epharmReceipts: 43765,
  snSellers: 714,
  recognized: 501,
  snSellers30d: 969,
  recognized30d: 883,
  complete: true,
  ...over,
})

describe('TillsOnline', () => {
  it('counts every till that sold, a pharmacy with two tills counts twice (11.12.2026)', () => {
    setQuery({ data: data() })
    hooks.useStandardNCoverage.mockReturnValueOnce({
      data: [
        snRow(addDays(today, -2), { snTills: 552, coveredTills: 528 }),
        snRow(yesterday, { snTills: 0, coveredTills: 0 }), // tills not read that day: the tile keeps the last read day
        snRow(today, { complete: false, snTills: 400, coveredTills: 10 }),
      ],
    })
    render(<TillsOnline period={period} />)
    const kpis = screen.getByTestId('an-tills-kpis')
    expect(kpis).toHaveTextContent('Покрытие касс')
    expect(kpis).toHaveTextContent('95,7%')
    expect(kpis).toHaveTextContent('528 из 552 касс, продававших в Стандарт-Н')
  })

  it('has no till tile before tills were first read', () => {
    setQuery({ data: data() })
    hooks.useStandardNCoverage.mockReturnValueOnce({ data: [snRow(yesterday)] })
    render(<TillsOnline period={period} />)
    expect(screen.getByTestId('an-tills-kpis')).not.toHaveTextContent('Покрытие касс')
  })

  it('measures the share against pharmacies that sold in Standard-N, not every card (09.12.2026)', () => {
    setQuery({ data: data() })
    hooks.useStandardNCoverage.mockReturnValueOnce({
      data: [snRow(yesterday, { coveredPharmacies: 460, snPharmacies: 490 }), snRow(today, { complete: false, coveredPharmacies: 10 })],
    })
    render(<TillsOnline period={period} />)
    const kpis = screen.getByTestId('an-tills-kpis')
    // The finished day counts, today (still opening) does not: 460 of 490, not 10 of 491 and not of 536 cards.
    expect(kpis).toHaveTextContent('93,9%')
    expect(kpis).toHaveTextContent('460 из 490 аптек, продававших в Стандарт-Н')
    expect(kpis).not.toHaveTextContent('536')
  })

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
