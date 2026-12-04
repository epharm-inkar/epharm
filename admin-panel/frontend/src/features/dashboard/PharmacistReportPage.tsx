// «Отчёт по фармацевтам» (Sasha, 03.12.2026): active days, sales, promo sales, tips shown and accepted of every
// pharmacist for the chosen days; a row opens into each tip and each receipt. The substitutions block stays on
// «Аналитика»; both pages keep one period in the address.

import { useState } from 'react'
import { Button, Empty, IconButton, Input, Metric, PageHeader } from '@/ui'
import { IconBox, IconCheck, IconChevLeft, IconChevRight, IconPharmacist, IconReceipt } from '@/ui/icons'
import { describeError } from '@/lib/describeError'
import { usePharmacistReport } from '@/lib/queries/dashboard'
import { useT } from '@/i18n'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import { PeriodBar } from './PeriodBar'
import { PharmacistReportTable } from './PharmacistReportTable'
import { ruDay, useAnalyticsPeriod } from './analyticsPeriod'
import { percentRu } from './pharmacistUsage'
import {
  DEFAULT_SORT,
  REPORT_FILTERS,
  filterReport,
  reportTotals,
  sortReport,
  type ReportFilter,
  type ReportSort,
} from './pharmacistReport'

const PAGE_SIZE = 25

export default function PharmacistReportPage() {
  const t = useT()
  const { period, today, setPeriod } = useAnalyticsPeriod()
  const query = usePharmacistReport(period)
  const [sort, setSort] = useState<ReportSort>(DEFAULT_SORT)
  const [filter, setFilter] = useState<ReportFilter>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)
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

  const rows = sortReport(filterReport(data.rows, filter, search), sort)
  const sum = reportTotals(data.rows)
  const acceptedShare = sum.shown > 0 ? Math.round((sum.accepted / sum.shown) * 1000) / 10 : 0
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
  const goTo = (next: number) => {
    setPage(next)
    setOpenId(null)
  }

  const figures = [
    {
      label: t('prep.mPeople'),
      value: formatNum(sum.people),
      sub: t('prep.mPeopleSub', { n: formatNum(sum.promoPeople) }),
      accent: 'ink' as const,
      icon: <IconPharmacist size={16} />,
      help: t('prep.hPeople'),
    },
    {
      label: t('prep.mSold'),
      value: formatKzt(sum.amount),
      sub: t('prep.pcs', { n: formatNum(Math.round(sum.packs)) }),
      accent: 'green' as const,
      icon: <IconReceipt size={16} />,
      help: t('prep.hSold'),
    },
    {
      label: t('prep.mPromo'),
      value: formatKzt(sum.promoAmount),
      sub: t('prep.pcs', { n: formatNum(Math.round(sum.promoPacks)) }),
      accent: 'amber' as const,
      icon: <IconBox size={16} />,
      help: t('prep.hPromo'),
    },
    {
      label: t('prep.mAccepted'),
      value: formatNum(sum.accepted),
      sub: t('prep.mAcceptedSub', { n: formatNum(sum.shown), v: percentRu(acceptedShare) }),
      accent: 'green' as const,
      icon: <IconCheck size={16} />,
      help: t('prep.hAccepted'),
    },
  ]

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
      <dl className="card divide-y divide-ink-100 px-4 py-1 sm:hidden" data-testid="prep-kpis-phone">
        {figures.map((figure) => (
          <div key={figure.label} className="flex items-baseline justify-between gap-3 py-2">
            <dt className="text-[12px] font-semibold text-ink-500">{figure.label}</dt>
            <dd className="text-right">
              <span className="num block whitespace-nowrap text-[16px] font-bold text-ink-900">{figure.value}</span>
              <span className="text-[12px] text-ink-500">{figure.sub}</span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="hidden grid-cols-2 gap-3 sm:grid xl:grid-cols-4 xl:gap-4" data-testid="prep-kpis">
        {figures.map((figure) => (
          <Metric key={figure.label} {...figure} />
        ))}
      </div>

      <section className="card min-w-0 p-4 sm:p-5" aria-label={t('prep.title')}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div
            className="scrollbar-thin -mx-1 flex w-full gap-1.5 overflow-x-auto px-1 sm:mx-0 sm:w-auto sm:px-0"
            role="group"
            aria-label={t('prep.filterAria')}
          >
            {REPORT_FILTERS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                data-testid={`prep-filter-${id}`}
                onClick={() => {
                  setFilter(id)
                  goTo(0)
                }}
                className={`h-9 shrink-0 whitespace-nowrap rounded-md border px-3 text-[13px] font-bold transition-colors ${
                  filter === id
                    ? 'border-ink-900 bg-ink-900 text-white'
                    : 'hairline bg-paper-card text-ink-700 hover:bg-paper-hover'
                }`}
              >
                {t(`prep.filter.${id}`)}
              </button>
            ))}
          </div>
          <div className="w-full sm:ml-auto sm:w-[280px]">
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
              rows={visible}
              from={current * PAGE_SIZE + 1}
              sort={sort}
              onSort={(next) => {
                setSort(next)
                goTo(0)
              }}
              period={period}
              openId={openId}
              onOpen={(id) => setOpenId(openId === id ? null : id)}
            />
            <nav
              className="hairline mt-1 flex flex-wrap items-center justify-between gap-2 border-t pt-3"
              aria-label={t('subst.pages')}
            >
              <span className="text-[12px] text-ink-500" data-testid="prep-count">
                {t('prep.count', { n: formatNum(rows.length) })}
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
