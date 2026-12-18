// Тесты Sidebar — рендер 12 пунктов, активный пункт, callback onSelect,
// collapse, брендинг (Epharm), Contract widget — у всех empty state на этапе MVP.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Sidebar } from './Sidebar'
import { USERS } from '@/mocks/fixtures'

function setup(overrides: Partial<Parameters<typeof Sidebar>[0]> = {}) {
  const onSelect = vi.fn()
  const onSelectTrainingTab = vi.fn()
  const onToggle = vi.fn()
  const onContractOpen = vi.fn()
  const utils = render(
    <Sidebar
      active="rules"
      onSelect={onSelect}
      collapsed={false}
      onToggle={onToggle}
      onContractOpen={onContractOpen}
      activeTrainingTab="courses"
      onSelectTrainingTab={onSelectTrainingTab}
      user={USERS.damir}
      {...overrides}
    />,
  )
  return { onSelect, onSelectTrainingTab, onToggle, onContractOpen, ...utils }
}

describe('Sidebar — брендинг', () => {
  it('в expanded — логотип и аптечный wordmark ePharm', () => {
    const { container } = setup()
    expect(container.querySelector('svg')).toBeInTheDocument() // бренд = SVG-логотип
    expect(screen.getByText('ePharm')).toBeInTheDocument()
    expect(screen.getByText(/Операционный центр/i)).toBeInTheDocument()
  })

  it('в expanded — нет упоминания старого бренда PharmaPay', () => {
    const { container } = setup()
    expect(container.innerHTML).not.toMatch(/PharmaPay/i)
  })
})

describe('Sidebar — навигация', () => {
  it('для HQ: разделы после упрощения 17.12.2026, управление в отдельном нижнем блоке', () => {
    const { container } = setup({ user: USERS.bauyrzhan })
    ;['Аналитика', 'Мотивация фармацевтов', 'Обучение', 'Экраны и кассы', 'Управление'].forEach(
      (label) => expect(screen.getByRole('button', { name: label })).toBeEnabled(),
    )
    ;['Аптеки и товары', 'Фармацевты'].forEach((label) =>
      expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument(),
    )
    // Merch stays in the list, closed and labelled (owner, 17.12.2026: «неактивным сделай»).
    expect(screen.getByRole('button', { name: 'Мерчендайзинг Не подключено' })).toBeDisabled()
    const bottom = container.querySelector('[aria-label="Управление"]')
    expect(bottom?.querySelector('button')).toHaveTextContent('Управление')
    expect(bottom?.closest('nav')).toBeNull()
  })

  it('бизнес-роль не получает обучение; неподключённый мерч не становится доступом', async () => {
    const { onSelect } = setup()
    expect(screen.queryByRole('button', { name: /^Обучение$/ })).not.toBeInTheDocument()
    const merch = screen.getByRole('button', { name: /^Мерчендайзинг/ })
    expect(merch).toBeDisabled()
    await userEvent.click(merch)
    expect(onSelect).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Кабинет производителя/ })).not.toBeInTheDocument()
  })

  it('обучение — один пункт без подменю: вкладки живут на странице (25.11.2026)', () => {
    setup({ user: USERS.lms, active: 'lms', activeTrainingTab: 'courses' })
    expect(screen.getByRole('button', { name: 'Обучение' })).toHaveAttribute('aria-current', 'page')
    ;['Дашборд', 'Онлайн-курсы', 'Посещаемость', 'AI-Экзаменация'].forEach((label) =>
      expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument(),
    )
    expect(screen.queryByRole('button', { name: 'Мотивация фармацевтов' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Мерчендайзинг' })).not.toBeInTheDocument()
    expect(screen.queryByTestId('contract-widget-empty')).not.toBeInTheDocument()
  })

  it('раздел подсвечен, когда открыт любой его пункт; клик ведёт на первый пункт раздела', async () => {
    const { onSelect } = setup({ active: 'finance' })
    expect(screen.getByRole('button', { name: 'Мотивация фармацевтов' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.queryByRole('button', { name: /Сверка чеков/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Аналитика' }))
    expect(onSelect).toHaveBeenCalledWith('dashboard')
  })

  it('мерч неактивен даже при явном серверном праве (17.12.2026)', async () => {
    const { onSelect } = setup({
      user: { ...USERS.lms, role: 'REGIONAL_MANAGER' },
      canViewMerchInventory: true,
      canViewMerchPlacements: true,
      active: 'lms',
    })
    expect(screen.queryByRole('button', { name: 'Мотивация фармацевтов' })).not.toBeInTheDocument()
    const merch = screen.getByRole('button', { name: /^Мерчендайзинг/ })
    expect(merch).toBeDisabled()
    await userEvent.click(merch)
    expect(onSelect).not.toHaveBeenCalled()
  })
})

describe('Sidebar — collapse', () => {
  it('кнопка свернуть вызывает onToggle', async () => {
    const user = userEvent.setup()
    const { onToggle } = setup()
    await user.click(screen.getByTitle(/Свернуть/i))
    expect(onToggle).toHaveBeenCalledOnce()
  })

  it('в collapsed — кнопка логотипа разворачивает сайдбар', async () => {
    const user = userEvent.setup()
    const { onToggle } = setup({ collapsed: true })
    await user.click(screen.getByTitle(/Развернуть сайдбар/i))
    expect(onToggle).toHaveBeenCalled()
  })

  it('на мобильном сайдбар работает как выезжающий drawer', async () => {
    const onMobileClose = vi.fn()
    const user = userEvent.setup()
    const { container, rerender } = setup({ mobileOpen: false, onMobileClose })
    expect(container.querySelector('aside')).toHaveClass('invisible', '-translate-x-full')

    rerender(
      <Sidebar
        active="rules"
        onSelect={vi.fn()}
        collapsed={false}
        mobileOpen
        onMobileClose={onMobileClose}
        onToggle={vi.fn()}
        onContractOpen={vi.fn()}
        user={USERS.damir}
      />,
    )
    expect(container.querySelector('aside')).toHaveClass('visible', 'translate-x-0')
    await user.click(screen.getByRole('button', { name: 'Закрыть навигацию' }))
    expect(onMobileClose).toHaveBeenCalledOnce()
  })
})

describe('Sidebar — Contract widget на пустых данных (MVP)', () => {
  it.each([USERS.damir, USERS.aigerim, USERS.bauyrzhan] as const)(
    'у %s — empty state без цифр',
    (user) => {
      setup({ user })
      expect(screen.getByTestId('contract-widget-empty')).toBeInTheDocument()
      expect(screen.getByText(/Не подписан/i)).toBeInTheDocument()
      expect(screen.queryByTestId('contract-widget-active')).not.toBeInTheDocument()
    },
  )

  it('empty state не содержит ни одного процента или валюты', () => {
    setup()
    const widget = screen.getByTestId('contract-widget-empty')
    expect(widget).not.toHaveTextContent(/%/)
    expect(widget).not.toHaveTextContent(/₸/)
  })

  it('empty state не кликабелен (нет button внутри)', () => {
    setup()
    expect(screen.getByTestId('contract-widget-empty').querySelector('button')).toBeNull()
  })

  it('в collapsed — статичный shield (не кликабелен), onContractOpen не вызывается', async () => {
    const user = userEvent.setup()
    const { onContractOpen } = setup({ collapsed: true })
    const placeholder = screen.getByTitle(/Нет активного контракта/i)
    expect(placeholder.tagName).toBe('DIV')
    await user.click(placeholder)
    expect(onContractOpen).not.toHaveBeenCalled()
  })

  it('заголовок «Контракт» виден в empty state', () => {
    setup()
    expect(screen.getByText(/^Контракт$/i)).toBeInTheDocument()
  })
})
