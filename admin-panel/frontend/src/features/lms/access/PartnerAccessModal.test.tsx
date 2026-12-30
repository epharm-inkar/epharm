import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { TrainingProgramDto } from '@/lib/api-types'
import { api } from '@/lib/api'
import { PartnerAccessModal } from './PartnerAccessModal'

const program = { id: 'p1', name: 'Курс', manufacturer: 'Санто' } as TrainingProgramDto
const access = (id: string, programIds: string[]) => ({
  id, company: `Компания ${id}`, login: id, programIds, createdAt: '2026-12-30T00:00:00Z', lastSeenAt: null,
})

function open() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PartnerAccessModal program={program} onClose={() => undefined} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: [access('here', ['p1']), access('other', ['p2'])] })
})
afterEach(() => vi.restoreAllMocks())

describe('«Доступ клиенту»', () => {
  it('makes a login and shows what to send, once', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { partner: access('santo', ['p1']), password: 'abcd-efgh-jkmn' } })
    const user = userEvent.setup()
    open()
    await screen.findByText('Компания here')
    await user.click(screen.getByRole('button', { name: 'Создать логин и пароль' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Логин: от 3 латинских букв')
    await user.type(screen.getByLabelText('Логин'), 'santo')
    await user.click(screen.getByRole('button', { name: 'Создать логин и пароль' }))
    expect(await screen.findByText(/Пароль: abcd-efgh-jkmn/)).toHaveTextContent('/partner')
    expect(post).toHaveBeenCalledWith('/api/admin/training/partners', { company: 'Санто', login: 'santo', programId: 'p1' })
  })

  it('opens the course to a client who already has a login', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({ data: access('other', ['p2', 'p1']) })
    const user = userEvent.setup()
    open()
    await user.selectOptions(await screen.findByLabelText('Кому'), 'other')
    await user.click(screen.getByRole('button', { name: 'Открыть этот курс' }))
    expect(put).toHaveBeenCalledWith('/api/admin/training/partners/other/programs/p1')
  })

  it('closes the access only after a question', async () => {
    const remove = vi.spyOn(api, 'delete').mockResolvedValue({ data: access('here', []) })
    const user = userEvent.setup()
    open()
    const row = (await screen.findByText('Компания here')).closest('li')!
    await user.click(within(row).getByRole('button', { name: 'Закрыть' }))
    expect(remove).not.toHaveBeenCalled()
    await user.click(within(row).getByRole('button', { name: 'Закрыть доступ' }))
    expect(remove).toHaveBeenCalledWith('/api/admin/training/partners/here/programs/p1')
  })
})
