// Единый axios-клиент к Spring-backend'у.
//
// Поведение:
//   - Request interceptor: подкладывает Authorization: Bearer <accessToken> если есть.
//   - Response interceptor: на 401 пробует /refresh — если успех, retry оригинала; иначе logout.
//   - Раскрывает доменные ошибки (ApiErrorResponse → axios error.response.data).
//
// Использование:
//   import { api } from '@/lib/api'
//   const { data } = await api.post<LoginResponse>('/admin/auth/login', { email, password })

import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios'
import type {
  ApiErrorResponse,
  AuthTokens,
  LoginResponse,
  RefreshResponse,
  UserDto,
} from './api-types'
import { tokenStore } from './tokenStore'

// Базовый URL бэкенда. В проде пуст ('') → same-origin (Caddy проксирует /api/*),
// в dev — localhost:8080. Экспортируем: image-прокси (proxyMedia) строит абсолютный
// src от того же базового URL, что и axios, чтобы картинки били в тот же бэкенд.
export const BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:8080'

// Подписки на logout — store подписывается, чтобы синхронно очистить authedUser при провале refresh.
type LogoutHandler = () => void
const logoutHandlers: LogoutHandler[] = []
export const onForcedLogout = (handler: LogoutHandler): (() => void) => {
  logoutHandlers.push(handler)
  return () => {
    const idx = logoutHandlers.indexOf(handler)
    if (idx >= 0) logoutHandlers.splice(idx, 1)
  }
}
const fireLogout = (): void => {
  logoutHandlers.forEach((h) => h())
}
const tokenRefreshHandlers: Array<(tokens: AuthTokens) => void> = []
export const onTokensRefreshed = (handler: (tokens: AuthTokens) => void): (() => void) => {
  tokenRefreshHandlers.push(handler)
  return () => {
    const index = tokenRefreshHandlers.indexOf(handler)
    if (index >= 0) tokenRefreshHandlers.splice(index, 1)
  }
}

// Refresh-state — нужен чтобы параллельные 401-запросы не запускали refresh параллельно.
// Все ждут одного промиса.
let refreshInFlight: { epoch: number; promise?: Promise<AuthTokens | null> } | null = null
let adminSessionEpoch = 0

// Текущие токены — нам нужны для interceptor'а вне React-tree. Store обновляет это поле
// setTokens changes the session; same-session refresh rotates tokens without advancing its epoch.
let currentTokens: AuthTokens | null = null
export const setTokens = (tokens: AuthTokens | null): void => {
  adminSessionEpoch++
  refreshInFlight = null
  currentTokens = tokens
}
export const getTokens = (): AuthTokens | null => currentTokens

export const api: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  timeout: 15_000,
})

api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const request = config as SessionConfig
    if (
      request._adminSessionEpoch !== undefined &&
      request._adminSessionEpoch !== adminSessionEpoch
    ) {
      throw new axios.CanceledError('Сессия изменилась.')
    }
    request._adminSessionEpoch = adminSessionEpoch
    if (currentTokens?.accessToken) {
      config.headers.set('Authorization', `Bearer ${currentTokens.accessToken}`)
    }
    return config
  },
  (error) => {
    throw error
  },
  { synchronous: true },
)

// Маркер чтобы не уйти в бесконечный цикл retry.
interface RetryableConfig extends AxiosRequestConfig {
  _retried?: boolean
  _adminSessionEpoch?: number
}
interface SessionConfig extends InternalAxiosRequestConfig {
  _adminSessionEpoch?: number
}

api.interceptors.response.use(
  (resp) => {
    if ((resp.config as SessionConfig)._adminSessionEpoch !== adminSessionEpoch)
      throw new axios.CanceledError('Сессия изменилась.')
    return resp
  },
  async (error: AxiosError<ApiErrorResponse>) => {
    const original = error.config as RetryableConfig | undefined
    const status = error.response?.status
    if (
      original?._adminSessionEpoch !== undefined &&
      original._adminSessionEpoch !== adminSessionEpoch
    ) {
      return Promise.reject(new axios.CanceledError('Сессия изменилась.'))
    }

    // Если 401 и есть refresh — пробуем обновить токены и retry.
    if (
      status === 401 &&
      original &&
      !original._retried &&
      currentTokens?.refreshToken &&
      // Не пробуем refresh-цикл на /refresh самом — он же провалился.
      !original.url?.includes('/admin/auth/refresh') &&
      !original.url?.includes('/admin/auth/login')
    ) {
      original._retried = true
      const epoch = adminSessionEpoch
      try {
        const tokens = await ensureRefreshing(currentTokens.refreshToken, epoch)
        if (epoch !== adminSessionEpoch)
          return Promise.reject(new axios.CanceledError('Сессия изменилась.'))
        if (tokens) {
          original.headers = original.headers ?? {}
          ;(original.headers as Record<string, string>)['Authorization'] =
            `Bearer ${tokens.accessToken}`
          return api.request(original)
        }
      } catch (refreshError) {
        if (epoch !== adminSessionEpoch)
          return Promise.reject(new axios.CanceledError('Сессия изменилась.'))
        // A temporary refresh outage is not proof that this account was signed out.
        // Surface that failure so callers do not treat the original 401 as a denial.
        return Promise.reject(refreshError)
      }
      if (epoch === adminSessionEpoch) fireLogout()
    }

    return Promise.reject(error)
  },
)

/** Whose session a token is: the JWT subject; null when the token is not a readable JWT. */
function subjectOf(accessToken: string | undefined): string | null {
  try {
    const payload = accessToken?.split('.')[1]
    if (!payload) return null
    const sub = (JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: unknown }).sub
    return typeof sub === 'string' && sub ? sub : null
  } catch {
    return null
  }
}

/**
 * The admin is often open in several tabs (02.12.2026: renewing in one tab signed the other out). A refresh token works
 * once, so when another tab of the SAME user has already renewed the session, its tokens are the valid ones.
 */
function tokensOfOtherTab(ownRefreshToken: string): AuthTokens | null {
  const stored = tokenStore.load()?.tokens
  if (!stored?.refreshToken || stored.refreshToken === ownRefreshToken) return null
  const subject = subjectOf(currentTokens?.accessToken)
  return subject !== null && subject === subjectOf(stored.accessToken) ? stored : null
}

const stillValid = (tokens: AuthTokens) => Date.parse(tokens.accessTokenExpiresAt) > Date.now() + 5_000

/** One renewal at a time across the tabs; browsers without Web Locks go on as before. */
function acrossTabs<T>(run: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  return locks ? (locks.request('epharm.admin.refresh', run) as Promise<T>) : run()
}

async function ensureRefreshing(refreshToken: string, epoch: number): Promise<AuthTokens | null> {
  if (refreshInFlight?.epoch === epoch && refreshInFlight.promise) return refreshInFlight.promise
  const flight: { epoch: number; promise?: Promise<AuthTokens | null> } = { epoch }
  refreshInFlight = flight
  flight.promise = (async () => {
    const accept = (tokens: AuthTokens) => {
      if (epoch !== adminSessionEpoch) return null
      currentTokens = tokens
      tokenRefreshHandlers.forEach((handler) => handler(tokens))
      return tokens
    }
    try {
      return await acrossTabs(async () => {
        const other = tokensOfOtherTab(refreshToken)
        if (other && stillValid(other)) return accept(other)
        const { data } = await api.post<RefreshResponse>('/api/admin/auth/refresh', {
          refreshToken: other?.refreshToken ?? refreshToken,
        })
        return accept(data.tokens)
      })
    } catch (error) {
      if (axios.isAxiosError(error) && [401, 403].includes(error.response?.status ?? 0)) {
        // Another tab may have renewed between our read and our request.
        const other = epoch === adminSessionEpoch ? tokensOfOtherTab(refreshToken) : null
        if (other && stillValid(other)) return accept(other)
        if (epoch === adminSessionEpoch) currentTokens = null
        return null
      }
      throw error
    } finally {
      if (refreshInFlight === flight) refreshInFlight = null
    }
  })()
  return flight.promise
}

// ── Auth API клиент-функции ─────────────────────────────────────────────

export const authApi = {
  login: (email: string, password: string) =>
    api.post<LoginResponse>('/api/admin/auth/login', { email, password }).then((r) => r.data),

  // Capture the outgoing bearer before local logout replaces the session. The refresh token tells the server which
  // browser signs out, so the account stays signed in on the other devices (17.12.2026).
  logout: () =>
    axios
      .post<void>(`${BASE_URL}/api/admin/auth/logout`, currentTokens ? { refreshToken: currentTokens.refreshToken } : undefined, {
        timeout: 15_000,
        headers: currentTokens ? { Authorization: `Bearer ${currentTokens.accessToken}` } : {},
      })
      .then(() => undefined),

  me: () => api.get<UserDto>('/api/admin/auth/me').then((r) => r.data),
}

// ── Утилита: достать ApiErrorCode из AxiosError ─────────────────────────

import type { ApiErrorCode } from './api-types'

export function errorCodeOf(err: unknown): ApiErrorCode | null {
  if (axios.isAxiosError<ApiErrorResponse>(err)) {
    return err.response?.data?.code ?? null
  }
  return null
}
