import type { Page } from '@playwright/test'

import {
  ACCOUNTS,
  expect,
  test,
  openSidebarModule,
  sidebarModule,
  trainingTab,
  type DevAccount,
} from './fixtures'

async function loginForRole(page: Page, account: DevAccount, landingPath: string): Promise<void> {
  await page.goto('/login')
  await page.getByLabel(/Email/i).fill(account.email)
  await page.getByLabel(/Пароль/i).fill(account.password)
  await page.getByRole('button', { name: /^Войти/i }).click()
  await page.waitForURL(`**${landingPath}`, { timeout: 10_000 })
}

test.describe('Role access — обучение', () => {
  // Owner, 17.12.2026: «Обучение» is «Курсы» and «Сертификаты»; the program lives inside the course card,
  // the dashboard, assignments, events, attendance, results, analytics, settings and the AI exam are gone.
  test('HQ видит курсы и сертификаты только для просмотра', async ({ freshPage }) => {
    await loginForRole(freshPage, ACCOUNTS.bauyrzhan, '/dashboard')

    await expect(sidebarModule(freshPage, 'Аналитика')).toBeVisible()
    await openSidebarModule(freshPage, 'Обучение')
    await expect(freshPage).toHaveURL(/\/lms$/)
    await expect(trainingTab(freshPage, 'Курсы')).toHaveAttribute('aria-current', 'page')
    await expect(freshPage.getByTestId('training-read-only')).toHaveText('Только просмотр')
    await expect(freshPage.getByRole('button', { name: 'Новый курс' })).toHaveCount(0)
    for (const removed of ['Дашборд', 'Программы', 'Назначения', 'Ещё'])
      await expect(trainingTab(freshPage, removed)).toHaveCount(0)

    await trainingTab(freshPage, 'Сертификаты').click()
    await expect(freshPage).toHaveURL(/\/lms\?tab=certificates$/)
    await expect(freshPage.getByPlaceholder('Номер, фармацевт, курс или дата выдачи')).toBeVisible()

    await freshPage.goto('/ai-exam')
    await expect(freshPage).toHaveURL(/\/lms$/)
  })

  test('руководитель обучения изолирован от HQ и сохраняет управляющие действия', async ({
    freshPage,
  }) => {
    await loginForRole(freshPage, ACCOUNTS.lms, '/lms')

    await expect(
      freshPage.getByRole('banner').getByRole('button', { name: new RegExp(ACCOUNTS.lms.name) }),
    ).toBeVisible()
    await expect(sidebarModule(freshPage, 'Обучение')).toBeVisible()
    await expect(sidebarModule(freshPage, 'Аналитика')).toHaveCount(0)
    await expect(freshPage.getByRole('button', { name: /Rules Engine/i })).toHaveCount(0)

    await expect(trainingTab(freshPage, 'Курсы')).toHaveAttribute('aria-current', 'page')
    await expect(freshPage.getByRole('heading', { level: 1, name: 'Курсы' })).toBeVisible()
    await expect(freshPage.getByRole('button', { name: 'Новый курс' })).toBeVisible()
    // The sidebar holds modules only, no second copy of these tabs.
    await expect(
      freshPage
        .getByRole('complementary', { name: 'Основная навигация' })
        .getByRole('button', { name: 'Курсы', exact: true }),
    ).toHaveCount(0)

    await trainingTab(freshPage, 'Сертификаты').click()
    await expect(freshPage).toHaveURL(/\/lms\?tab=certificates$/)
    await expect(freshPage.getByRole('heading', { level: 1, name: 'Сертификаты' })).toBeVisible()
    await freshPage.goBack()
    await expect(freshPage).toHaveURL(/\/lms$/)
    await expect(trainingTab(freshPage, 'Курсы')).toHaveAttribute('aria-current', 'page')

    await freshPage.goto('/lms?tab=programs')
    await expect(trainingTab(freshPage, 'Курсы')).toHaveAttribute('aria-current', 'page')

    await freshPage.goto('/dashboard')
    await expect(freshPage).toHaveURL(/\/lms$/)
  })
})
