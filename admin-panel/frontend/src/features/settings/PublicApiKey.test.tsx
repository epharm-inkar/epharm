import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useUiStore } from '@/app/store'
import PublicApiKey from './PublicApiKey'
import { generateKey, keyLooksValid } from './apiKeyRules'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), delete: vi.fn(), defaults: { baseURL: 'https://epharm.inkar.kz' } }))
vi.mock('@/lib/api', () => ({ api }))

const off = { enabled: false }
const on = { enabled: true, keyEnding: 'cXYZ', setBy: 'Григорий', setAt: '2026-12-14T05:00:00Z', lastUsedAt: null }
const view = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PublicApiKey />
    </QueryClientProvider>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  useUiStore.setState({ language: 'ru' })
})

describe('PublicApiKey', () => {
  it('generates long random keys the server accepts', () => {
    const a = generateKey()
    expect(a).toHaveLength(32)
    expect(keyLooksValid(a)).toBe(true)
    expect(generateKey()).not.toBe(a)
    expect(keyLooksValid('short')).toBe(false)
    expect(keyLooksValid('ключ-на-кириллице-очень-длинный-1')).toBe(false)
  })

  it('says the API is off, saves a typed key once it is long enough and shows it once to copy', async () => {
    api.get.mockResolvedValue({ data: off })
    api.put.mockResolvedValue({ data: on })
    view()
    expect(await screen.findByText('Выключено: ключ не задан, API никому не отвечает')).toBeInTheDocument()
    const save = screen.getByTestId('apikey-save')
    await userEvent.type(screen.getByTestId('apikey-input'), 'short')
    expect(save).toBeDisabled()
    await userEvent.clear(screen.getByTestId('apikey-input'))
    await userEvent.type(screen.getByTestId('apikey-input'), 'Test-dashboard-key_2026!abcXYZ')
    await userEvent.click(save)
    expect(api.put).toHaveBeenCalledWith('/api/admin/public-api/key', { key: 'Test-dashboard-key_2026!abcXYZ' })
    expect(await screen.findByText('Включено, ключ заканчивается на «cXYZ»')).toBeInTheDocument()
    expect(screen.getByTestId('apikey-saved')).toHaveTextContent('Test-dashboard-key_2026!abcXYZ')
    expect(screen.getByTestId('apikey-input')).toHaveValue('')
    expect(screen.getByText('Описание API (Swagger)')).toHaveAttribute('href', 'https://epharm.inkar.kz/api/public/v1/docs')
  })

  it('switches the API off only after a confirmation', async () => {
    api.get.mockResolvedValue({ data: on })
    api.delete.mockResolvedValue({ data: off })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    view()
    await userEvent.click(await screen.findByRole('button', { name: 'Выключить API' }))
    expect(api.delete).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Выключить API' }))
    await waitFor(() => expect(screen.getByTestId('apikey-status')).toHaveTextContent('Выключено'))
    expect(confirm).toHaveBeenCalledTimes(2)
  })
})
