// Dashboard — TanStack Query хуки страницы «Аналитика». С 01.12.2026 все блоки читают один период
// (дни Алматы, оба края включены), поэтому период входит в ключ запроса.

import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type {
  DashboardSummaryDto,
  PharmacistEventKind,
  PharmacistEventsDto,
  PharmacistReportDto,
  PromoProductsReportDto,
  RecommendationAnalyticsDto,
  SalesReportDto,
  StandardNCoverageDayDto,
  StandardNTillsDto,
  SubstitutionSellersDto,
  CabinetUsageDto,
  TillPresenceDto,
} from '@/lib/api-types'

export interface PeriodParams {
  from: string
  to: string
}

const dashboardKeys = {
  all: ['dashboard'] as const,
  summary: (period?: PeriodParams) =>
    [...dashboardKeys.all, 'summary', period?.from ?? '', period?.to ?? ''] as const,
  cabinet: (period: PeriodParams) => [...dashboardKeys.all, 'cabinet', period.from, period.to] as const,
  tills: (period: PeriodParams) => [...dashboardKeys.all, 'tills', period.from, period.to] as const,
  standardN: (period?: PeriodParams) =>
    [...dashboardKeys.all, 'standardn-coverage', period?.from ?? '', period?.to ?? ''] as const,
  standardNTills: () => [...dashboardKeys.all, 'standardn-tills'] as const,
  sales: (period: PeriodParams) => [...dashboardKeys.all, 'sales', period.from, period.to] as const,
  substitutions: (period: PeriodParams) =>
    [...dashboardKeys.all, 'substitutions', period.from, period.to] as const,
  pharmacistReport: (period: PeriodParams) =>
    [...dashboardKeys.all, 'pharmacist-report', period.from, period.to] as const,
  promoProducts: (period: PeriodParams) =>
    [...dashboardKeys.all, 'promo-products', period.from, period.to] as const,
  pharmacistEvents: (id: string, kind: PharmacistEventKind, page: number, period: PeriodParams) =>
    [...dashboardKeys.all, 'pharmacist-events', id, kind, page, period.from, period.to] as const,
  recommendations: (page: number, size: number, period?: PeriodParams) =>
    [...dashboardKeys.all, 'recommendations', page, size, period?.from ?? '', period?.to ?? ''] as const,
}

export function useDashboardSummary(period?: PeriodParams) {
  return useQuery<DashboardSummaryDto>({
    queryKey: dashboardKeys.summary(period),
    queryFn: () =>
      api
        .get<DashboardSummaryDto>('/api/admin/dashboard/summary', {
          params: period ? { from: period.from, to: period.to } : undefined,
        })
        .then((r) => r.data),
    // Another period keeps the old figures on screen until the new ones arrive (no flash of zeros).
    placeholderData: keepPreviousData,
    // Keep summary counters current alongside the live sales journal.
    refetchInterval: 15_000,
  })
}

/**
 * Real coverage by day: pharmacies and sellers measured against what sold in Standard-N (09.12.2026). The server
 * recomputes it once an hour, so a slow refresh is enough.
 */
export function useStandardNCoverage(period?: PeriodParams) {
  return useQuery<StandardNCoverageDayDto[]>({
    queryKey: dashboardKeys.standardN(period),
    queryFn: () =>
      api
        .get<StandardNCoverageDayDto[]>('/api/admin/dashboard/standardn-coverage', {
          params: period ? { from: period.from, to: period.to } : undefined,
        })
        .then((r) => r.data),
    placeholderData: keepPreviousData,
    refetchInterval: 600_000,
  })
}

/** Tills of the last finished day measured against Standard-N, and those ePharm got no receipts from (11.12.2026). */
export function useStandardNTills() {
  return useQuery<StandardNTillsDto>({
    queryKey: dashboardKeys.standardNTills(),
    queryFn: () =>
      api.get<StandardNTillsDto>('/api/admin/dashboard/standardn-tills').then((r) => r.data),
    refetchInterval: 600_000,
  })
}

/** Tills with ePharm online: now and by day of the period. */
export function useTillPresence(period: PeriodParams) {
  return useQuery<TillPresenceDto>({
    queryKey: dashboardKeys.tills(period),
    queryFn: () =>
      api
        .get<TillPresenceDto>('/api/admin/dashboard/tills', { params: { from: period.from, to: period.to } })
        .then((r) => r.data),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })
}

/** The pharmacists' cabinet for the period: visitors, sections, sources, screen errors. */
export function useCabinetUsage(period: PeriodParams) {
  return useQuery<CabinetUsageDto>({
    queryKey: dashboardKeys.cabinet(period),
    queryFn: () =>
      api
        .get<CabinetUsageDto>('/api/admin/dashboard/cabinet', { params: { from: period.from, to: period.to } })
        .then((r) => r.data),
    placeholderData: keepPreviousData,
    refetchInterval: 300_000,
  })
}

/** Substitution tips by pharmacist and pharmacy for the period. */
export function useSubstitutionSellers(period: PeriodParams) {
  return useQuery<SubstitutionSellersDto>({
    queryKey: dashboardKeys.substitutions(period),
    queryFn: () =>
      api
        .get<SubstitutionSellersDto>('/api/admin/dashboard/substitutions', {
          params: { from: period.from, to: period.to },
        })
        .then((r) => r.data),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })
}

/** «Эффективность продаж»: each pharmacist in each pharmacy, the period and as many days before it. */
export function useSalesReport(period: PeriodParams) {
  return useQuery<SalesReportDto>({
    queryKey: dashboardKeys.sales(period),
    queryFn: () =>
      api
        .get<SalesReportDto>('/api/admin/dashboard/sales', { params: { from: period.from, to: period.to } })
        .then((r) => r.data),
    placeholderData: keepPreviousData,
    refetchInterval: 120_000,
  })
}

/** The report by pharmacist: one row per pharmacist for the period. */
export function usePharmacistReport(period: PeriodParams) {
  return useQuery<PharmacistReportDto>({
    queryKey: dashboardKeys.pharmacistReport(period),
    queryFn: () =>
      api
        .get<PharmacistReportDto>('/api/admin/dashboard/pharmacist-report', {
          params: { from: period.from, to: period.to },
        })
        .then((r) => r.data),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })
}

/** The report by promo product: sales, the trend, substitutions and cross-sells of each active promo. */
export function usePromoProductsReport(period: PeriodParams) {
  return useQuery<PromoProductsReportDto>({
    queryKey: dashboardKeys.promoProducts(period),
    queryFn: () =>
      api
        .get<PromoProductsReportDto>('/api/admin/dashboard/promo-products', {
          params: { from: period.from, to: period.to },
        })
        .then((r) => r.data),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })
}

/** Each tip and each receipt of one pharmacist; the caller remounts per pharmacist, so lists never mix. */
export function usePharmacistEvents(id: string, kind: PharmacistEventKind, page: number, period: PeriodParams) {
  return useQuery<PharmacistEventsDto>({
    queryKey: dashboardKeys.pharmacistEvents(id, kind, page, period),
    queryFn: () =>
      api
        .get<PharmacistEventsDto>('/api/admin/dashboard/pharmacist-report/events', {
          params: { pharmacistId: id, kind, page, size: 20, from: period.from, to: period.to },
        })
        .then((r) => r.data),
    placeholderData: keepPreviousData,
  })
}

/** Аналитика показ→продажа + постраничный журнал показов и продаж (V032/V037). */
export function useRecommendationAnalytics(page = 0, size = 50, period?: PeriodParams) {
  return useQuery<RecommendationAnalyticsDto>({
    queryKey: dashboardKeys.recommendations(page, size, period),
    queryFn: () =>
      api
        .get<RecommendationAnalyticsDto>('/api/admin/dashboard/recommendations', {
          params: period ? { page, size, from: period.from, to: period.to } : { page, size },
        })
        .then((r) => r.data),
    placeholderData: keepPreviousData,
    // Авто-обновление: новые показы/продажи с кассы появляются в разделе без ручного F5.
    refetchInterval: 15_000,
  })
}
