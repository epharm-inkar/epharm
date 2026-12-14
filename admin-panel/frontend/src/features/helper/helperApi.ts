// The assistant for the head of the network, division heads and pharmacy network managers (INK-542, demo).
// Mirrors kz.epharm.helper.HelperDtos.

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useUiStore } from '@/app/store'

export type HelperRole = 'director' | 'division' | 'manager' | 'pharmacy'

export interface HelperAiStatus {
  connected: boolean
  model: string | null
  keyEnding: string | null
  setBy: string | null
  setAt: string | null
}
export interface HelperAccess {
  allowed: boolean
  ai: HelperAiStatus | null
}
export interface HelperDivision {
  number: number
  director: string
  pharmacies: number
}
export interface HelperManager {
  name: string
  divisions: number[]
  pharmacies: number
}
export interface HelperPeople {
  divisions: HelperDivision[]
  managers: HelperManager[]
  pharmacies: number
  dataTo: string | null
}
export interface HelperFigures {
  amount: number
  receipts: number
  promoAmount: number
  amountBefore: number
  receiptsBefore: number
  promoAmountBefore: number
}
export interface HelperDay {
  day: string
  amount: number
  receipts: number
  amountBefore: number
}
export interface HelperPharmacy {
  profileId: number
  number: string
  name: string
  city: string
  address: string
  division: number | null
  director: string
  manager: string
  category: string
  figures: HelperFigures
  missing: number
  stopped: number
  openSignals: number
}
export interface HelperProduct {
  productId: number
  name: string
  manufacturer: string
  amount: number
  amountBefore: number
  quantity: number
  promo: boolean
}
export interface HelperGap {
  productId: number
  name: string
  manufacturer: string
  pharmacies: number
  of: number
  weeklyPerPharmacy: number
  where: string[]
}
export interface HelperGaps {
  from: string | null
  to: string | null
  coreShare: number
  coreProducts: number
  missing: HelperGap[]
  stopped: HelperGap[]
}
export type SignalStatus = 'new' | 'in_work' | 'resolved'
export interface HelperSignal {
  id: string
  source: string
  profileId: number | null
  number: string | null
  place: string
  receivedAt: string
  topic: string
  text: string
  status: SignalStatus
  resolution: string
  updatedBy: string
  updatedAt: string
  history: { at?: string; by?: string; status?: string; note?: string }[]
}
export interface HelperScope {
  role: HelperRole
  id: string | null
  title: string
  subtitle: string
  pharmacies: number
}
export interface HelperReport {
  scope: HelperScope
  days: number
  from: string
  to: string
  previousFrom: string
  previousTo: string
  complete: boolean
  totals: HelperFigures
  daily: HelperDay[]
  pharmacies: HelperPharmacy[]
  risers: HelperProduct[]
  fallers: HelperProduct[]
  promoProducts: HelperProduct[]
  gaps: HelperGaps
  signals: HelperSignal[]
}
export type FindingKind = 'growth' | 'drop' | 'gap' | 'promo' | 'signal' | 'trend'
export type HelperTab = 'pharmacies' | 'products' | 'gaps' | 'promo' | 'signals'
export interface HelperFinding {
  kind: FindingKind
  title: string
  text: string
  action: string
  tab: HelperTab
}
export interface HelperBrief {
  engine: string
  headline: string
  findings: HelperFinding[]
  dataTo: string
  generatedAt: string
  aiError: string | null
}

export interface HelperView {
  role: HelperRole
  id: string | null
  days: 7 | 28
}

const keys = {
  access: (user?: string) => ['helper', 'access', user ?? ''] as const,
  people: ['helper', 'people'] as const,
  report: (v: HelperView) => ['helper', 'report', v.role, v.id ?? '', v.days] as const,
  brief: (v: HelperView) => ['helper', 'brief', v.role, v.id ?? '', v.days] as const,
}

const params = (v: HelperView) => ({ role: v.role, id: v.id ?? undefined, days: v.days })

/** Whether this account sees the assistant: the server decides (only the shared HQ account for the demo). */
export function useHelperAccess() {
  const user = useUiStore((s) => s.authedUser)
  return useQuery<HelperAccess>({
    queryKey: keys.access(user?.id),
    queryFn: ({ signal }) => api.get<HelperAccess>('/api/admin/helper/access', { signal }).then((r) => r.data),
    enabled: !!user,
    staleTime: 5 * 60_000,
    retry: false,
  })
}

export function useHelperPeople() {
  return useQuery<HelperPeople>({
    queryKey: keys.people,
    queryFn: () => api.get<HelperPeople>('/api/admin/helper/people').then((r) => r.data),
    staleTime: 10 * 60_000,
  })
}

export function useHelperReport(view: HelperView) {
  return useQuery<HelperReport>({
    queryKey: keys.report(view),
    queryFn: () =>
      api.get<HelperReport>('/api/admin/helper/report', { params: params(view), timeout: 180_000 }).then((r) => r.data),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  })
}

export function useHelperBrief(view: HelperView) {
  return useQuery<HelperBrief>({
    queryKey: keys.brief(view),
    queryFn: () =>
      api.get<HelperBrief>('/api/admin/helper/brief', { params: params(view), timeout: 180_000 }).then((r) => r.data),
    staleTime: 10 * 60_000,
    retry: false,
  })
}

export function useUpdateSignal() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { id: string; status: SignalStatus; note?: string }) =>
      api
        .patch<HelperSignal>(`/api/admin/helper/signals/${encodeURIComponent(body.id)}`, {
          status: body.status,
          note: body.note ?? '',
        })
        .then((r) => r.data),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['helper', 'report'] })
    },
  })
}

export function useSetAiKey() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (key: string) =>
      api.put<HelperAiStatus>('/api/admin/helper/ai', { key }, { timeout: 120_000 }).then((r) => r.data),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['helper'] })
    },
  })
}
