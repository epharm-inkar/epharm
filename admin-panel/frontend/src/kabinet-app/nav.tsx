// Whose eyes the page is seen with lives in the address (?as=division:4), so a link opens the same thing for everyone.

import { useCallback, useMemo, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import type { Role, View } from './api'
import type { Sort } from './sort'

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

/** One value of the address («?by=manager»): a link opens the page just as it was left. */
export function useParam<T extends string>(key: string, options: readonly T[], first: T): [T, (value: T) => void] {
  const [sp, setSp] = useSearchParams()
  const raw = sp.get(key)
  const set = useCallback((value: T) => setSp((old) => {
    const next = new URLSearchParams(old)
    if (value === first) next.delete(key)
    else next.set(key, value)
    return next
  }, { replace: true }), [setSp, key, first])
  return [options.find((o) => o === raw) ?? first, set]
}

/** Free text of the address: a search. */
export function useWord(key: string): [string, (value: string) => void] {
  const [sp, setSp] = useSearchParams()
  const set = useCallback((value: string) => setSp((old) => {
    const next = new URLSearchParams(old)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true }), [setSp, key])
  return [sp.get(key) ?? '', set]
}

/** The sorting of a table, «?sort=amount.desc»; an address without it means the table's own order. */
export function useSort(): [Sort, (sort: Sort) => void] {
  const [raw, set] = useWord('sort')
  const sort = useMemo<Sort>(() => (raw ? { key: raw.replace(/\.(asc|desc)$/, ''), dir: raw.endsWith('.desc') ? 'desc' : 'asc' } : null), [raw])
  return [sort, useCallback((s: Sort) => set(s ? `${s.key}.${s.dir}` : ''), [set])]
}
