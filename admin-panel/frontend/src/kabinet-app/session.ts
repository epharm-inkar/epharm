// Who is signed in. An administrator comes with the sign-in of the ePharm admin (the same browser storage, so one sign-in
// serves both); a division head or a manager comes with a personal link and a session the server keeps in a cookie.

import axios from 'axios'
import { api, authApi, onForcedLogout, onTokensRefreshed, setTokens } from '@/lib/api'
import { tokenStore } from '@/lib/tokenStore'
import { DEMO } from './demo/on'

const listeners = new Set<() => void>()
const changed = () => listeners.forEach((tell) => tell())

// The demonstration knows nobody, even where an administrator is signed in.
const kept = DEMO ? null : tokenStore.load()
if (kept) setTokens(kept.tokens)

onTokensRefreshed((tokens) => {
  const now = tokenStore.load()
  if (now) tokenStore.save({ ...now, tokens })
})
onForcedLogout(() => {
  tokenStore.clear()
  setTokens(null)
  changed()
})

export function onSessionChange(tell: () => void): () => void {
  listeners.add(tell)
  return () => listeners.delete(tell)
}

export async function signIn(email: string, password: string): Promise<void> {
  const { tokens, user } = await authApi.login(email.trim(), password)
  tokenStore.save({ tokens, user })
  setTokens(tokens)
  changed()
}

export async function signOut(): Promise<void> {
  // The page must let go of the account even when the server does not answer.
  await Promise.allSettled([authApi.logout(), api.post('/api/kabinet/leave')])
  tokenStore.clear()
  setTokens(null)
  changed()
}

/** «#enter=…» of a personal link: used once and taken out of the address before anything else reads it. */
export async function enterByLink(): Promise<boolean> {
  const found = /^#enter=([\w-]{20,64})$/.exec(window.location.hash)
  if (!found) return false
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
  await api.post('/api/kabinet/enter', { text: found[1] })
  return true
}

export function problem(error: unknown): string {
  if (axios.isAxiosError<{ message?: string; code?: string }>(error)) {
    if (error.response?.data?.code === 'INVALID_CREDENTIALS') return 'Неверная почта или пароль'
    const said = error.response?.data?.message
    if (said && error.response && error.response.status < 500) return said
    if (error.response?.status === 503 && said) return said
    if (!error.response) return 'Нет связи с сервером. Проверьте интернет и повторите.'
    return 'Сервер не ответил как надо. Повторите через минуту.'
  }
  return 'Не получилось. Повторите ещё раз.'
}

export const statusOf = (error: unknown): number => (axios.isAxiosError(error) ? (error.response?.status ?? 0) : 0)
