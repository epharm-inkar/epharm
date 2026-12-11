import { describe, expect, it, beforeEach, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useUiStore } from '@/app/store'
import type { StandardNTillsDto } from '@/lib/api-types'
import { TillsWithoutEpharm } from './TillsWithoutEpharm'

const hooks = vi.hoisted(() => ({ useStandardNTills: vi.fn() }))
vi.mock('@/lib/queries/dashboard', () => hooks)

const tills = (over: Partial<StandardNTillsDto> = {}): StandardNTillsDto => ({
  day: '2026-12-10',
  tills: 552,
  coveredTills: 549,
  without: [
    { profileId: 201, wsId: 2, pharmacy: 'Аптека 12, Абая 5', city: 'Уральск', receipts: 145, otherTillCovered: true },
    { profileId: 305, wsId: 7, pharmacy: null, city: null, receipts: 30, otherTillCovered: false },
    { profileId: 118, wsId: 1, pharmacy: 'Аптека 3, Ленина 1', city: 'Актобе', receipts: 2, otherTillCovered: false },
  ],
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  useUiStore.setState({ language: 'ru' })
})

const names = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.querySelector('td')?.firstChild?.textContent)

describe('TillsWithoutEpharm', () => {
  it('lists tills that sold without ePharm, busiest first, and names a profile without a card', () => {
    hooks.useStandardNTills.mockReturnValue({ data: tills(), isError: false })
    render(<TillsWithoutEpharm />)
    expect(screen.getByText('Кассы без ePharm за 10.12.2026: 3')).toBeInTheDocument()
    expect(names()).toEqual([
      'Аптека 12, Абая 5',
      'Нет карточки в ePharm, профиль Стандарт-Н 305',
      'Аптека 3, Ленина 1',
    ])
  })

  it('sorts by a heading: first click, second turns it, third returns the own order', async () => {
    hooks.useStandardNTills.mockReturnValue({ data: tills(), isError: false })
    render(<TillsWithoutEpharm />)
    const receipts = screen.getByRole('button', { name: /Чеков/ })
    await userEvent.click(receipts)
    expect(screen.getByRole('columnheader', { name: /Чеков/ })).toHaveAttribute('aria-sort', 'descending')
    await userEvent.click(receipts)
    expect(names()[0]).toBe('Аптека 3, Ленина 1')
    expect(screen.getByRole('columnheader', { name: /Чеков/ })).toHaveAttribute('aria-sort', 'ascending')
    await userEvent.click(receipts)
    expect(names()[0]).toBe('Аптека 12, Абая 5')
    expect(screen.getByRole('columnheader', { name: /Чеков/ })).toHaveAttribute('aria-sort', 'none')
  })

  it('says so when every till sent receipts, shows nothing before tills were read, reports an error', () => {
    hooks.useStandardNTills.mockReturnValue({ data: tills({ without: [] }), isError: false })
    const { unmount } = render(<TillsWithoutEpharm />)
    expect(screen.getByTestId('an-tills-gaps-none')).toHaveTextContent('За 10.12.2026 все кассы')
    unmount()
    hooks.useStandardNTills.mockReturnValue({ data: tills({ day: null, without: [] }), isError: false })
    const { container, unmount: u2 } = render(<TillsWithoutEpharm />)
    expect(container).toBeEmptyDOMElement()
    u2()
    hooks.useStandardNTills.mockReturnValue({ data: undefined, isError: true, error: new Error('сеть') })
    render(<TillsWithoutEpharm />)
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось загрузить кассы без ePharm')
  })
})
