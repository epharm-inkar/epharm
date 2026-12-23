// «Отчёт по фармацевтам» (Sasha, 03.12.2026): one table, a row per pharmacist with his eight columns for the chosen
// days; a row opens into each tip and each receipt. 04.12.2026 Grigoriy found the first version unclear: the filter
// buttons and the cards above the table are gone, the headings say what is counted, «Итого» stands on top.
// The substitutions block stays on «Аналитика»; both pages keep one period in the address.

import { useState } from 'react'
import { Button, Empty, IconButton, Input, PageHeader } from '@/ui'
import { IconChevLeft, IconChevRight, IconClose, IconPharmacist } from '@/ui/icons'
import { describeError } from '@/lib/describeError'
import { usePharmacistReport } from '@/lib/queries/dashboard'
import { useT } from '@/i18n'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import { PeriodBar } from './PeriodBar'
import ReportDownloadButton from '@/features/reports/ReportDownloadButton'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { PharmacistReportTable, WIDE_REPORT } from './PharmacistReportTable'
import { ruDay, useAnalyticsPeriod } from './analyticsPeriod'
import { usePlaceTitle } from './placeTitle'
import {
  NEXT_GROUP,
  REPORT_GROUPS,
  groupReport,
  hasWork,
  narrowReport,
  reportTotals,
  searchReport,
  sortReport,
  type ReportFilter,
  type ReportGroup,
  type ReportRow,
  type ReportSort,
} from './pharmacistReport'

const PAGE_SIZE = 25

export default function PharmacistReportPage() {
  const t = useT()
  const { period, today, setPeriod } = useAnalyticsPeriod()
  const query = usePharmacistReport(period)
  const [sort, setSort] = useState<ReportSort>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)
  const [by, setBy] = useState<ReportGroup>('seller')
  const [places, setPlaces] = useState<ReportFilter[]>([])
  const titleOf = usePlaceTitle()
  const wide = useMediaQuery(WIDE_REPORT)
  const data = query.data

  const head = (
    <>
      <PageHeader title={t('prep.title')} subtitle={t('prep.subtitle')} />
      <PeriodBar period={period} today={today} onChange={setPeriod} />
    </>
  )

  if (!data) {
    return (
      <div className="flex flex-col gap-5">
        {head}
        <div role={query.isError ? 'alert' : 'status'}>
          <Empty
            title={query.isError ? t('prep.errTitle') : t('prep.loading')}
            body={query.isError ? describeError(query.error) : undefined}
            icon={<IconPharmacist size={26} />}
            action={
              query.isError ? (
                <Button onClick={() => query.refetch()} disabled={query.isFetching}>
                  {t('common.retry')}
                </Button>
              ) : undefined
            }
          />
        </div>
      </div>
    )
  }

  const working = data.rows.filter(hasWork)
  const inside = narrowReport(working, places)
  const listed: ReportRow[] = by === 'seller' ? inside : groupReport(inside, by, (id) => titleOf(by, id))
  const rows = sortReport(searchReport(listed, search), sort)
  const totals = reportTotals(rows)
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
  const goTo = (next: number) => {
    setPage(next)
    setOpenId(null)
  }

  const show = (next: ReportGroup, filters: ReportFilter[]) => {
    setBy(next)
    setPlaces(filters)
    setSearch('')
    goTo(0)
  }
  const open = (id: string) => {
    if (by === 'seller') return setOpenId(openId === id ? null : id)
    show(NEXT_GROUP[by], [...places.filter((p) => p.place !== by), { place: by, id }])
  }

  return (
    <div className="flex flex-col gap-5" data-testid="prep">
      {head}
      {query.isError && (
        <div
          role="alert"
          className="hairline flex items-center gap-3 rounded-md border bg-accent-warning/10 px-4 py-2 text-[12px] font-semibold text-ink-700"
        >
          <span>{t('common.staleWarn', { e: describeError(query.error) })}</span>
          <Button size="sm" variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
            {t('common.retry')}
          </Button>
        </div>
      )}
      {data.missingDays > 0 && (
        <p
          role="status"
          className="hairline rounded-md border bg-accent-warning/10 px-4 py-2 text-[12px] font-semibold text-ink-700"
          data-testid="prep-missing"
        >
          {t('prep.missing', { n: formatNum(data.missingDays) })}
        </p>
      )}

      <section className="card min-w-0 p-4 sm:p-5" aria-label={t('prep.title')}>
        <div
          className="hairline mb-3 grid grid-cols-2 gap-1 rounded-md border bg-paper-hover p-1 sm:inline-grid sm:grid-cols-4"
          role="group"
          aria-label={t('subst.byAria')}
          data-testid="prep-by"
        >
          {REPORT_GROUPS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={by === value}
              onClick={() => show(value, places)}
              className={`h-9 rounded px-4 text-[13px] font-bold transition-colors ${
                by === value ? 'bg-paper-card text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-900'
              }`}
            >
              {t(`subst.by.${value}`)}
            </button>
          ))}
        </div>
        {places.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2" data-testid="prep-places">
            {places.map((place) => {
              const title = titleOf(place.place, place.id)
              return (
                <button
                  key={place.place}
                  type="button"
                  onClick={() => show(place.place, places.filter((p) => p !== place))}
                  aria-label={t('subst.clear', { v: title })}
                  title={t('subst.clear', { v: title })}
                  className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-md bg-brand-green-100 px-3 py-1 text-left text-[13px] font-bold text-brand-green-700"
                >
                  <span className="min-w-0 break-words">{title}</span>
                  <IconClose size={14} className="shrink-0" />
                </button>
              )
            })}
          </div>
        )}
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-1 basis-[320px] text-[13px] leading-5 text-ink-700" data-testid="prep-how">
            {t(by !== 'seller' ? 'prep.howGroup' : wide ? 'prep.how' : 'prep.howList')}
          </p>
          <ReportDownloadButton
            allowed
            path="/api/admin/dashboard/pharmacist-report.xlsx"
            params={{ from: period.from, to: period.to }}
            filename={`pharmacist-report-${period.from}-${period.to}.xlsx`}
            label={t('prep.excel')}
          />
          <div className="w-full sm:w-[280px]">
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                goTo(0)
              }}
              placeholder={t('subst.search')}
              aria-label={t('subst.search')}
              data-testid="prep-search"
            />
          </div>
        </div>
        {visible.length === 0 ? (
          <Empty title={t('prep.empty')} icon={<IconPharmacist size={22} />} />
        ) : (
          <div className={query.isFetching ? 'opacity-70' : ''}>
            <PharmacistReportTable
              by={by}
              rows={visible}
              totals={totals}
              from={current * PAGE_SIZE + 1}
              sort={sort}
              onSort={(next) => {
                setSort(next)
                goTo(0)
              }}
              period={period}
              openId={openId}
              onOpen={open}
            />
            <nav
              className="hairline mt-1 flex flex-wrap items-center justify-between gap-2 border-t pt-3"
              aria-label={t('subst.pages')}
            >
              <span className="text-[12px] text-ink-500" data-testid="prep-count">
                {by === 'seller'
                  ? t('prep.count', { n: formatNum(rows.length), z: formatNum(data.rows.length - working.length) })
                  : t('prep.countGroups', { n: formatNum(rows.length) })}
              </span>
              {pages > 1 && (
                <span className="flex items-center gap-2">
                  <IconButton
                    tip={t('recan.prev')}
                    aria-label={t('recan.prev')}
                    disabled={current === 0}
                    onClick={() => goTo(current - 1)}
                  >
                    <IconChevLeft size={16} />
                  </IconButton>
                  <span className="num text-[12px] text-ink-500">
                    {t('recan.page', { page: current + 1, total: pages })}
                  </span>
                  <IconButton
                    tip={t('recan.next')}
                    aria-label={t('recan.next')}
                    disabled={current + 1 >= pages}
                    onClick={() => goTo(current + 1)}
                  >
                    <IconChevRight size={16} />
                  </IconButton>
                </span>
              )}
            </nav>
          </div>
        )}
      </section>

      <ul className="flex flex-col gap-1.5 text-[12px] leading-5 text-ink-500" data-testid="prep-rules">
        <li>{t('prep.ruleActive', { from: ruDay(data.activeFrom), to: ruDay(data.activeTo) })}</li>
        <li>{t('prep.ruleAccepted')}</li>
        <li>{t('prep.ruleSales')}</li>
        <li>{t('prep.ruleBonus')}</li>
        {(data.unknown.receipts > 0 || data.unknown.shown > 0) && (
          <li data-testid="prep-unknown">
            {t('prep.unknown', {
              r: formatNum(data.unknown.receipts),
              v: formatKzt(data.unknown.amount),
              s: formatNum(data.unknown.shown),
              a: formatNum(data.unknown.accepted),
            })}
          </li>
        )}
      </ul>
    </div>
  )
}
