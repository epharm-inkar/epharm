import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { demoReport } from './demo'
import PartnerDemoPage from './PartnerDemoPage'
import PartnerPage from './PartnerPage'

const STORAGE = 'epharm.partner.session.v1'
const answers = new Map<string, () => Response>()
const calls: { path: string; init: RequestInit }[] = []
const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status })

function fillIn(login: string, password: string) {
  fireEvent.change(screen.getByLabelText('Логин'), { target: { value: login } })
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: password } })
}

function open(page = <PartnerPage />) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{page}</MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  answers.clear()
  calls.length = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '')
    calls.push({ path, init })
    return (answers.get(path) ?? json({ message: 'нет ответа' }, 500))()
  })
  answers.set('/api/partner/me', json({ company: 'Компания', courses: [{ programId: 'p1', title: 'Мой курс' }] }))
  answers.set('/api/partner/courses/p1/report', json({ ...demoReport(), programId: 'p1', title: 'Мой курс' }))
})
afterEach(() => vi.unstubAllGlobals())

describe('the cabinet of a course owner', () => {
  it('signs in, shows the course and its results, and signs out', async () => {
    answers.set('/api/partner/login', json({ token: 'secret-token', expiresAt: '2027-01-30T00:00:00Z' }))
    answers.set('/api/partner/logout', () => new Response(null, { status: 204 }))
    const user = userEvent.setup()
    open()
    fillIn(' santo ', 'abcd-efgh-jkmn')
    await user.click(screen.getByRole('button', { name: 'Войти' }))
    expect(await screen.findByRole('heading', { name: 'Мой курс' })).toBeInTheDocument()
    expect(await screen.findByText(/прошли курс: \d+ из 640/)).toBeInTheDocument()
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ login: 'santo', password: 'abcd-efgh-jkmn' })
    expect(new Headers(calls[1].init.headers).get('Authorization')).toBe('Bearer secret-token')
    expect(localStorage.getItem(STORAGE)).toBe('secret-token')
    await user.click(screen.getByRole('button', { name: 'Выйти' }))
    expect(screen.getByLabelText('Логин')).toBeInTheDocument()
    expect(localStorage.getItem(STORAGE)).toBeNull()
  })

  it('says why the sign-in failed', async () => {
    answers.set('/api/partner/login', json({ message: 'Неверный логин или пароль' }, 401))
    const user = userEvent.setup()
    open()
    await user.click(screen.getByRole('button', { name: 'Войти' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Введите логин и пароль')
    fillIn('santo', 'wrong')
    await user.click(screen.getByRole('button', { name: 'Войти' }))
    expect(await screen.findByText('Неверный логин или пароль')).toBeInTheDocument()
  })

  it('an ended session returns to the sign-in', async () => {
    localStorage.setItem(STORAGE, 'old')
    answers.set('/api/partner/me', json({ message: 'Войдите' }, 401))
    open()
    expect(await screen.findByText('Вход закончился, войдите ещё раз')).toBeInTheDocument()
    expect(localStorage.getItem(STORAGE)).toBeNull()
  })

  it('a failed report offers to try again', async () => {
    localStorage.setItem(STORAGE, 'token')
    const report = answers.get('/api/partner/courses/p1/report')!
    answers.set('/api/partner/courses/p1/report', json({ message: 'Сервер занят' }, 503))
    const user = userEvent.setup()
    open()
    expect(await screen.findByText('Сервер занят')).toBeInTheDocument()
    answers.set('/api/partner/courses/p1/report', report)
    await user.click(screen.getByRole('button', { name: 'Повторить' }))
    expect(await screen.findByText(/прошли курс/)).toBeInTheDocument()
  })

  it('the example opens without a sign-in or a request; the table sorts, reverses and returns', async () => {
    const user = userEvent.setup()
    open(<PartnerDemoPage />)
    expect(await screen.findByText('Это пример: курс, аптеки и цифры придуманы')).toBeInTheDocument()
    const table = within((await screen.findByRole('heading', { name: 'Где проходят' })).closest('section')!)
    const first = () => within(table.getAllByRole('row')[1]).getAllByRole('cell')[0].textContent
    const own = first()
    await user.click(table.getByRole('button', { name: 'Город' }))
    expect(first()).toBe('Актобе')
    await user.click(table.getByRole('button', { name: 'Город' }))
    expect(first()).toBe('Шымкент')
    await user.click(table.getByRole('button', { name: 'Город' }))
    expect(first()).toBe(own)
    await user.click(table.getByRole('button', { name: /Аптеки/ }))
    await user.type(table.getByPlaceholderText('Найти аптеку или город'), 'тараз')
    await waitFor(() => expect(table.getAllByRole('row')).toHaveLength(6))
    await user.click(screen.getByRole('button', { name: 'Курс' }))
    expect(await screen.findByRole('heading', { name: 'Из чего состоит курс' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Итоговый тест/ })).toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })
})
