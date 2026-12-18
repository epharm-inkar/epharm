// E2E: AppShell — Sidebar, Topbar, CommandPalette, role switcher, contract widget.

import { test, expect, moduleTab, openSidebarModule, sidebarModule } from './fixtures'

test.describe('Sidebar — навигация', () => {
  test('доступные Brand Manager разделы кликабельны', async ({ loggedInPage }) => {
    const sections = [
      // «Аналитика» has one section since 01.12.2026 (lift and campaign reports left the menu).
      { label: 'Аналитика', url: /\/dashboard/ },
      { module: 'Мотивация фармацевтов', label: 'Промо-кампании', url: /\/promo/ },
      // «Аптеки и товары», «Фармацевты» and «Сверка чеков» are gone (owner, 17.12.2026).
      { label: 'Экраны и кассы', url: /\/screens/ },
      { module: 'Мотивация фармацевтов', label: 'Финансы / выплаты', url: /\/finance/ },
      { label: 'Управление', url: /\/settings/ },
    ]
    // One level in the sidebar (25.11.2026): a module there, its sections as tabs on the page.
    for (const s of sections) {
      if (s.module) {
        await openSidebarModule(loggedInPage, s.module)
        const tab = moduleTab(loggedInPage, s.module, s.label)
        await tab.click()
        await expect(loggedInPage).toHaveURL(s.url)
        await expect(tab).toHaveAttribute('aria-current', 'page')
      } else {
        const module = sidebarModule(loggedInPage, s.label)
        await module.click()
        await expect(loggedInPage).toHaveURL(s.url)
        await expect(module).toHaveClass(/sidebar-active/)
      }
    }
  })

  test('активный пункт highlighted при текущей странице', async ({ loggedInPage }) => {
    await loggedInPage.goto('/promo')
    await expect(sidebarModule(loggedInPage, 'Мотивация фармацевтов')).toHaveClass(/sidebar-active/)
    await expect(
      moduleTab(loggedInPage, 'Мотивация фармацевтов', 'Промо-кампании'),
    ).toHaveAttribute('aria-current', 'page')
  })

  test('актуальный брендинг: логотип-глиф + ePharm workspace', async ({ loggedInPage }) => {
    await expect(
      loggedInPage
        .locator('aside[aria-label="Основная навигация"]')
        .getByText('ePharm', { exact: true }),
    ).toBeVisible()
    await expect(loggedInPage.getByText('Операционный центр', { exact: true })).toBeVisible()
    await expect(loggedInPage.locator('aside svg').first()).toBeVisible()
  })
})

test.describe('Sidebar — Contract widget', () => {
  test('Damir (без активного контракта) → empty state «Не подписан»', async ({ loggedInPage }) => {
    // MVP: ни у кого нет активного контракта
    await expect(loggedInPage.getByTestId('contract-widget-empty')).toBeVisible()
    await expect(loggedInPage.getByText(/Не подписан/i)).toBeVisible()
  })

  test('empty state не кликается (нет button внутри)', async ({ loggedInPage }) => {
    const widget = loggedInPage.getByTestId('contract-widget-empty')
    const button = widget.locator('button')
    expect(await button.count()).toBe(0)
  })
})

test.describe('Topbar — role-pill и logout', () => {
  test('role-pill показывает имя + роль', async ({ loggedInPage }) => {
    const rolePill = loggedInPage
      .getByRole('banner')
      .getByRole('button', { name: /Дамир Нурланов/ })
    await expect(rolePill).toBeVisible()
    await expect(rolePill).toContainText(/Brand Manager/i)
  })

  test('клик по role-pill → dropdown с «Сменить роль» + «Выйти»', async ({ loggedInPage }) => {
    await loggedInPage.getByRole('button', { name: /Дамир Нурланов/ }).click()
    await expect(loggedInPage.getByRole('menuitem', { name: /Сменить роль/i })).toBeVisible()
    await expect(loggedInPage.getByRole('menuitem', { name: /Выйти/i })).toBeVisible()
  })

  test('«Сменить роль» → открывает RoleSwitcher modal', async ({ loggedInPage }) => {
    await loggedInPage.getByRole('button', { name: /Дамир Нурланов/ }).click()
    await loggedInPage.getByRole('menuitem', { name: /Сменить роль/i }).click()
    // RoleSwitcher показывает список trial accounts
    await expect(loggedInPage.getByText(/Айгерим/)).toBeVisible()
    await expect(loggedInPage.getByText(/Бауыржан/)).toBeVisible()
  })
})

test.describe('Topbar — CommandPalette (⌘K / клик)', () => {
  test('клик по топбар-кнопке «⌘K K» открывает palette', async ({ loggedInPage }) => {
    // Кликаем видимую кнопку поиска с шорткатом (более устойчиво,
    // чем keyboard event, который может уйти не в тот focus).
    await loggedInPage.getByRole('button', { name: /Найти раздел или аптеку/i }).click()
    await expect(loggedInPage.getByPlaceholder('Раздел или аптека…', { exact: true })).toBeVisible()
  })

  test('Escape закрывает palette', async ({ loggedInPage }) => {
    await loggedInPage.getByRole('button', { name: /Найти раздел или аптеку/i }).click()
    await expect(loggedInPage.getByPlaceholder('Раздел или аптека…', { exact: true })).toBeVisible()
    await loggedInPage.keyboard.press('Escape')
    await expect(
      loggedInPage.getByPlaceholder('Раздел или аптека…', { exact: true }),
    ).not.toBeVisible()
  })

  test('фильтр по тексту работает', async ({ loggedInPage }) => {
    await loggedInPage.getByRole('button', { name: /Найти раздел или аптеку/i }).click()
    await loggedInPage.getByPlaceholder('Раздел или аптека…', { exact: true }).fill('Промо')
    await expect(loggedInPage.getByText('Промо-кампании').first()).toBeVisible()
  })
})

test.describe('Sidebar — collapse/expand', () => {
  test('collapse → ширина уменьшается до ~72px', async ({ loggedInPage }) => {
    const aside = loggedInPage.locator('aside').first()
    const before = (await aside.boundingBox())?.width ?? 0
    await loggedInPage.locator('aside button[title="Свернуть"]').click()
    // Даём transition'у завершиться
    await loggedInPage.waitForTimeout(300)
    const after = (await aside.boundingBox())?.width ?? 0
    expect(after).toBeLessThan(before)
    expect(after).toBeLessThanOrEqual(80)
  })

  test('expand button разворачивает обратно', async ({ loggedInPage }) => {
    await loggedInPage.locator('aside button[title="Свернуть"]').click()
    await loggedInPage.waitForTimeout(300)
    await loggedInPage.locator('aside button[title="Развернуть сайдбар"]').click()
    await loggedInPage.waitForTimeout(300)
    const width = (await loggedInPage.locator('aside').first().boundingBox())?.width ?? 0
    expect(width).toBeGreaterThan(200)
  })
})

test.describe('Empty sections (10 ещё не подключены к backend)', () => {
  const empties = [
    { url: '/dashboard', title: /Аналитика/ },
    { url: '/screens', title: /Управление экранами/ },
    { url: '/finance', title: /Финансы/ },
    { url: '/lift', title: /Аналитика lift/ },
    { url: '/settings', title: /Настройки/ },
  ]

  for (const e of empties) {
    test(`${e.url} рендерится без ошибок`, async ({ loggedInPage }) => {
      await loggedInPage.goto(e.url)
      await expect(loggedInPage.getByRole('heading', { level: 1, name: e.title })).toBeVisible()
    })
  }
})

test.describe('Removed sections (owner, 17.12.2026)', () => {
  const removed = [
    { url: '/reconcile', lands: /\/dashboard$/ },
    { url: '/pharmacists', lands: /\/dashboard$/ },
    { url: '/pharmacies', lands: /\/screens$/ },
    { url: '/storefront', lands: /\/screens$/ },
  ]
  for (const r of removed) {
    test(`${r.url} ведёт на живую страницу`, async ({ loggedInPage }) => {
      await loggedInPage.goto(r.url)
      await expect(loggedInPage).toHaveURL(r.lands)
    })
  }

  test('в шапке нет выбора месяца, мерчендайзинг в меню неактивен', async ({ loggedInPage }) => {
    await expect(loggedInPage.getByRole('banner').getByRole('button', { name: /2026/ })).toHaveCount(0)
    await expect(
      loggedInPage
        .getByRole('complementary', { name: 'Основная навигация' })
        .locator('[data-module="merch"]'),
    ).toBeDisabled()
  })
})
