// Whose eyes the page is seen with lives in the address (?as=division:4), so a link opens the same thing for everyone.

import { useCallback, useMemo, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import type { Role, View } from './api'

const ROLES: Role[] = ['director', 'division', 'manager', 'pharmacy']

export function parseView(raw: string | null, own: View): View {
  const at = raw?.indexOf(':') ?? -1
  if (!raw || at < 0) return own
  const role = raw.slice(0, at) as Role
  const id = raw.slice(at + 1)
  return ROLES.includes(role) && id ? { role, id } : own
}

export const viewKey = (v: View) => (v.id ? `${v.role}:${v.id}` : '')

export function withView(to: string, as: string | null): string {
  const [path, query = ''] = to.split('?')
  const q = new URLSearchParams(query)
  if (as && !q.has('as')) q.set('as', as)
  const s = q.toString()
  return `/${path.replace(/^\//, '')}${s ? `?${s}` : ''}`
}

export function useView(own: View): View {
  const [sp] = useSearchParams()
  const raw = sp.get('as')
  const { role, id } = own
  return useMemo(() => parseView(raw, { role, id }), [raw, role, id])
}

/** Go to a page of the cabinet and keep whose eyes it is seen with. */
export function useGo() {
  const navigate = useNavigate()
  const [sp] = useSearchParams()
  const as = sp.get('as')
  return useCallback((to: string, replace = false) => navigate(withView(to, as), { replace }), [navigate, as])
}

export function Go({ to, className, children, label }: { to: string; className?: string; children: ReactNode; label?: string }) {
  const [sp] = useSearchParams()
  return (
    <Link to={withView(to, sp.get('as'))} className={className} aria-label={label}>
      {children}
    </Link>
  )
}
