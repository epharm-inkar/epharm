// The whole way of a course owner's access (INK-942) on the real server: HQ gives a login, the client signs in on a phone and on
// a computer and sees their course and nothing else, HQ closes the access.
import type { APIRequestContext } from '@playwright/test'
import { ACCOUNTS, BACKEND_URL, expect, getBearer, test } from './fixtures'

const COURSE = 'Курс клиента'

/** A published course with two lessons, open to pharmacists by a program of the same name. */
async function addCourse(request: APIRequestContext, title: string): Promise<string> {
  const headers = { Authorization: await getBearer(request, ACCOUNTS.lms) }
  const send = async (method: 'post' | 'patch', path: string, data: object) => {
    const response = await request[method](`${BACKEND_URL}/api/admin/${path}`, { headers, data })
    expect(response.ok(), await response.text()).toBe(true)
    return (await response.json()) as { id: string }
  }
  const course = await send('post', 'lms/courses', { title })
  await send('post', `lms/courses/${course.id}/lessons`, { title: 'Первый урок', content: 'Текст первого урока', durationMin: 3 })
  await send('post', `lms/courses/${course.id}/lessons`, { title: 'Второй урок', content: 'Текст второго урока', durationMin: 4 })
  await send('patch', `lms/courses/${course.id}`, { status: 'published' })
  const program = await send('post', 'training/programs', {
    name: title,
    allowedFormats: ['online'],
    status: 'published',
    onlineCourseId: course.id,
    stages: [{ key: 'online_course', type: 'online_course', title, order: 0 }],
  })
  return program.id
}

test('владелец курса входит по выданному логину и видит только свой курс', async ({ freshPage, browser, request }, info) => {
  test.setTimeout(90_000)
  await addCourse(request, COURSE)
  const foreign = await addCourse(request, 'Чужой курс')
  await freshPage.goto('/login')
  await freshPage.getByLabel(/Email/i).fill(ACCOUNTS.lms.email)
  await freshPage.getByLabel(/Пароль/i).fill(ACCOUNTS.lms.password)
  await freshPage.getByRole('button', { name: /^Войти/i }).click()
  await freshPage.waitForURL('**/lms')

  const card = freshPage.getByTestId('course-card').filter({ hasText: COURSE })
  await card.getByRole('button', { name: 'Доступ клиенту' }).click()
  const dialog = freshPage.getByRole('dialog')
  const login = `client-${Date.now()}`
  await dialog.getByLabel('Компания').fill('Клиент')
  await dialog.getByLabel('Логин').fill(login)
  await dialog.getByRole('button', { name: 'Создать логин и пароль' }).click()
  const invitation = (await dialog.locator('pre').textContent()) ?? ''
  const password = /Пароль: (\S+)/.exec(invitation)?.[1] ?? ''
  expect(invitation).toContain(`Логин: ${login}`)
  expect(password).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/)

  for (const [name, viewport] of [
    ['phone', { width: 375, height: 812 }],
    ['desktop', { width: 1440, height: 900 }],
  ] as const) {
    const context = await browser.newContext({ viewport })
    const client = await context.newPage()
    await client.goto('/partner')
    await client.getByLabel('Логин').fill(login)
    await client.getByLabel('Пароль').fill('wrong')
    await client.getByRole('button', { name: 'Войти' }).click()
    await expect(client.getByRole('alert')).toHaveText('Неверный логин или пароль')
    await client.getByLabel('Пароль').fill(password)
    await client.getByRole('button', { name: 'Войти' }).click()
    await expect(client.getByRole('heading', { level: 1, name: COURSE })).toBeVisible()
    await expect(client.getByRole('heading', { name: 'По урокам' })).toBeVisible()
    await client.screenshot({ path: info.outputPath(`${name}-results.png`), fullPage: true })

    const download = client.waitForEvent('download')
    await client.getByRole('button', { name: 'Скачать Excel' }).click()
    expect((await download).suggestedFilename()).toBe('epharm-kurs.xlsx')

    await client.getByRole('button', { name: 'Курс', exact: true }).click()
    await expect(client.getByRole('heading', { name: 'Из чего состоит курс' })).toBeVisible()
    await client.getByRole('button', { name: /Второй урок/ }).first().click()
    await expect(client.frameLocator('iframe').getByText('Текст второго урока')).toBeVisible()
    await expect(client.getByTestId('phone-frame')).toBeVisible()
    await client.screenshot({ path: info.outputPath(`${name}-course.png`), fullPage: true })
    expect(await client.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

    // The console does not know this sign-in: neither its pages nor its API.
    const token = await client.evaluate(() => localStorage.getItem('epharm.partner.session.v1'))
    const headers = { Authorization: `Bearer ${token}` }
    for (const path of ['/api/admin/lms/courses', '/api/admin/training/partners', '/api/mobile/training/assignments'])
      expect((await request.get(`${BACKEND_URL}${path}`, { headers })).status()).toBe(401)
    await expect(client.getByText('Чужой курс')).toHaveCount(0)
    expect((await request.get(`${BACKEND_URL}/api/partner/courses/${foreign}/report`, { headers })).status()).toBe(404)
    await client.goto('/lms')
    await expect(client).toHaveURL(/\/login$/)
    await context.close()
  }

  const row = dialog.getByRole('listitem').filter({ hasText: login })
  await row.getByRole('button', { name: 'Закрыть' }).click()
  await row.getByRole('button', { name: 'Закрыть доступ' }).click()
  await expect(row).toHaveCount(0)
  const closed = await request.post(`${BACKEND_URL}/api/partner/login`, { data: { login, password } })
  expect(closed.status()).toBe(403)
})
