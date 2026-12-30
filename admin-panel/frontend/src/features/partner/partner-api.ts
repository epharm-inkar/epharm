import { BASE_URL } from '@/lib/api'
import type { CourseDto, CourseLessonKind } from '@/lib/api-types'

/**
 * The cabinet of a course's owner (INK-942). Its sign-in is its own: the token never comes from the console
 * or from the pharmacist's cabinet and is never sent to them.
 */

export interface PartnerCounts {
  assigned: number
  /** Everybody who began, those who passed as well. */
  started: number
  passed: number
}
export interface PartnerPlace {
  name: string
  city: string
  counts: PartnerCounts
}
export interface PartnerDay {
  date: string
  started: number
  passed: number
}
export interface PartnerLesson {
  id: string
  title: string
  kind: CourseLessonKind
  opened: number
  finished: number
  averageScore: number | null
  averageAttempts: number | null
}
export interface PartnerReport {
  programId: string
  title: string
  generatedAt: string
  counts: PartnerCounts
  passedWeek: number
  startedWeek: number
  certificates: number
  averageScore: number | null
  days: PartnerDay[]
  cities: PartnerPlace[]
  pharmacies: PartnerPlace[]
  lessons: PartnerLesson[]
}
export interface PartnerMe {
  company: string
  courses: { programId: string; title: string }[]
}

/** Where the pages read from: the server, or the example with made-up figures. */
export interface PartnerSource {
  key: string
  me: () => Promise<PartnerMe>
  report: (programId: string) => Promise<PartnerReport>
  content: (programId: string) => Promise<CourseDto>
  /** The Excel of the report; the example has none. */
  file?: (programId: string) => Promise<Blob>
}

export class PartnerApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const STORAGE = 'epharm.partner.session.v1'
const NO_CONNECTION = 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз'

export function keptSession(): string | null {
  try {
    return localStorage.getItem(STORAGE)
  } catch {
    return null
  }
}

export function keepSession(token: string | null): void {
  try {
    if (token) localStorage.setItem(STORAGE, token)
    else localStorage.removeItem(STORAGE)
  } catch {
    /* A browser without storage keeps the session until the page is closed. */
  }
}

async function call(path: string, init: RequestInit, token?: string): Promise<Response> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)
  let response: Response
  try {
    response = await fetch(`${BASE_URL}/api/partner${path}`, { ...init, headers, credentials: 'omit', cache: 'no-store' })
  } catch {
    throw new PartnerApiError(0, NO_CONNECTION)
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { message?: string }
    throw new PartnerApiError(response.status, body.message || 'Не получилось загрузить. Попробуйте ещё раз')
  }
  return response
}

export async function signIn(login: string, password: string): Promise<string> {
  const response = await call('/login', { method: 'POST', body: JSON.stringify({ login: login.trim(), password }) })
  return ((await response.json()) as { token: string }).token
}

/** Signing out of this page always works; the server is told when it can be reached. */
export async function signOut(token: string): Promise<void> {
  await call('/logout', { method: 'POST' }, token).catch(() => undefined)
}

export function serverSource(token: string): PartnerSource {
  const read = <T>(path: string) => call(path, {}, token).then((response) => response.json() as Promise<T>)
  return {
    key: 'server',
    me: () => read<PartnerMe>('/me'),
    report: (id) => read<PartnerReport>(`/courses/${id}/report`),
    content: (id) => read<CourseDto>(`/courses/${id}/content`),
    file: (id) => call(`/courses/${id}/report.xlsx`, {}, token).then((response) => response.blob()),
  }
}
