import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useUiStore } from '@/app/store'
import type { CabinetUsageDto } from '@/lib/api-types'
import { CabinetUsage } from './CabinetUsage'

const hooks = vi.hoisted(() => ({ useCabinetUsage: vi.fn() }))
vi.mock('@/lib/queries/dashboard', () => hooks)

const period = { from: '2026-12-21', to: '2026-12-23' }
const data: CabinetUsageDto = {
  people: 80,
  visits: 120,
  activePharmacists: 1000,
  daily: [
    { date: '2026-12-22', people: 50, visits: 60 },
    { date: '2026-12-23', people: 40, visits: 60 },
  ],
  sections: [
    { key: 'home', people: 80 },
    { key: 'someday', people: 4 },
  ],
  sources: [{ key: 'till', people: 60 }],
  devices: [{ key: 'phone', people: 20 }],
  errors: [{ text: 'TypeError: x', count: 3, people: 2, lastAt: '2026-12-23T05:00:00Z' }],
}
const setQuery = (over: object) =>
  hooks.useCabinetUsage.mockReturnValue({
    data: undefined,
    isError: false,
    error: null,
    isFetching: false,
    refetch: vi.fn(),
    ...over,
  })

beforeEach(() => {
  vi.clearAllMocks()
  useUiStore.setState({ language: 'ru' })
})

describe('CabinetUsage', () => {
  it('shows people as a share of the network, sections by name and screen errors', () => {
    setQuery({ data })
    render(<CabinetUsage period={period} />)
    expect(screen.getByTestId('an-cabinet-kpis')).toHaveTextContent('8% из 1 000')
    expect(screen.getByText('Главная')).toBeInTheDocument()
    expect(screen.getByText('someday')).toBeInTheDocument() // a section added later still shows
    expect(screen.getByText('С кассы')).toBeInTheDocument()
    expect(screen.getByTestId('an-cabinet-errors')).toHaveTextContent('TypeError: x')
  })

  it('says that nothing is counted yet instead of drawing zeros', () => {
    setQuery({
      data: {
        ...data,
        people: 0,
        visits: 0,
        daily: [],
        sections: [],
        sources: [],
        devices: [],
        errors: [],
      },
    })
    render(<CabinetUsage period={period} />)
    expect(screen.getByText(/Счётчик работает с 22.12.2026/)).toBeInTheDocument()
    expect(screen.queryByTestId('an-cabinet-kpis')).toBeNull()
  })

  it('offers a retry when the figures did not load', () => {
    setQuery({ isError: true, error: new Error('x') })
    render(<CabinetUsage period={period} />)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button')).toBeEnabled()
  })
})
