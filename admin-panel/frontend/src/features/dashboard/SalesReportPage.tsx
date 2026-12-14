// «Продажи» (Sasha, 14.12.2026): «чтобы она видела, как вообще продажи растут, падают в общем, по мотивации и по нашим
// рекомендациям». All sales, sales of the promo products and promo sold by an ePharm tip, each with its growth to as
// many days right before: the figures, the charts by city or division, the charts by day, then the list.

import { useState, type ReactNode } from 'react'
import { Button, Empty, Metric, PageHeader } from '@/ui'
import { IconBox, IconCheck, IconPharmacy, IconReconcile } from '@/ui/icons'
import { describeError } from '@/lib/describeError'
import { useSalesReport } from '@/lib/queries/dashboard'
import { useT } from '@/i18n'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import type { SalesReportDto } from '@/lib/api-types'
import { CoverageChart, COVERAGE_ACCENT, COVERAGE_SECONDARY, type CoveragePoint } from '@/features/pharmacists/CoverageChart'
import { PeriodBar } from './PeriodBar'
import { ruDay, useAnalyticsPeriod } from './analyticsPeriod'
import { percentRu } from './pharmacistUsage'
import { GrowthText } from './SalesGrowth'
import { SalesList } from './SalesList'
import { usePlaceTitle } from './placeTitle'
import { SalesPlaceChart, type PlaceBar } from './SalesPlaceChart'
import { growth, groupSales, promoShare, salesTotals, SALES_METRICS, type SalesMetric } from './salesReport'

type ChartPlace = 'city' | 'division'

export default function SalesReportPage() {
  const t = useT()
  const { period, today, setPeriod } = useAnalyticsPeriod()
  const query = useSalesReport(period)
  const data = query.data

  return (
    <div className="flex flex-col gap-5" data-testid="sales">
      <PageHeader title={t('sales.title')} subtitle={t('sales.subtitle')} />
      <PeriodBar period={period} today={today} onChange={setPeriod} />
      {!data ? (
        <div role={query.isError ? 'alert' : 'status'}>
          <Empty
            title={query.isError ? t('sales.errTitle') : t('sales.loading')}
            body={query.isError ? describeError(query.error) : undefined}
            icon={<IconReconcile size={26} />}
            action={
              query.isError ? (
                <Button onClick={() => query.refetch()} disabled={query.isFetching}>
                  {t('common.retry')}
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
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
          <SalesBody data={data} fetching={query.isFetching} />
        </>
      )}
    </div>
  )
}

function SalesBody({ data, fetching }: { data: SalesReportDto; fetching: boolean }) {
  const t = useT()
  const sum = salesTotals(data, [])
  const missing = data.missingDays + data.previousMissingDays
  return (
    <>
      <p className="text-[12px] text-ink-500" data-testid="sales-compare">
        {t('sales.compare', { from: ruDay(data.previousFrom), to: ruDay(data.previousTo) })}
      </p>
      {missing > 0 && (
        <p
          role="status"
          className="hairline rounded-md border bg-accent-warning/10 px-4 py-2 text-[12px] font-semibold text-ink-700"
          data-testid="sales-missing"
        >
          {t('sales.missing', { n: formatNum(data.missingDays), p: formatNum(data.previousMissingDays) })}
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4" data-testid="sales-kpis">
        <Metric
          label={t('sales.mAmount')}
          value={formatKzt(sum.now.amount)}
          meta={<Was now={sum.now.amount} before={sum.before.amount} format={formatKzt} />}
          accent="amber"
          icon={<IconBox size={16} />}
          help={t('sales.hAmount')}
        />
        <Metric
          label={t('sales.mPromo')}
          value={formatKzt(sum.now.promoAmount)}
          sub={promoShare(sum.now) === null ? undefined : t('sales.shareSub', { v: percentRu(promoShare(sum.now) ?? 0) })}
          meta={<Was now={sum.now.promoAmount} before={sum.before.promoAmount} format={formatKzt} />}
          accent="green"
          icon={<IconCheck size={16} />}
          help={t('sales.hPromo')}
        />
        <Metric
          label={t('sales.mTips')}
          value={formatKzt(sum.now.tipAmount)}
          sub={t('sales.tipsSub', { n: formatNum(sum.now.tipSold) })}
          meta={<Was now={sum.now.tipAmount} before={sum.before.tipAmount} format={formatKzt} />}
          accent="blue"
          icon={<IconReconcile size={16} />}
          help={t('sales.hTips')}
        />
        <Metric
          label={t('sales.mReceipts')}
          value={formatNum(sum.now.receipts)}
          sub={t('sales.sellersSub', { n: formatNum(sum.sellers) })}
          meta={<Was now={sum.now.receipts} before={sum.before.receipts} format={formatNum} />}
          accent="ink"
          icon={<IconPharmacy size={16} />}
          help={t('sales.hReceipts')}
        />
      </div>
      <PlaceCharts data={data} />
      <DayCharts data={data} />
      <SalesList data={data} fetching={fetching} />
      <ul className="flex flex-col gap-1.5 text-[12px] leading-5 text-ink-500" data-testid="sales-rules">
        <li>{t('sales.ruleAmount')}</li>
        <li>{t('sales.rulePromo')}</li>
        <li>{t('sales.ruleTips')}</li>
        <li>{t('sales.ruleGrowth')}</li>
      </ul>
    </>
  )
}

/** «было 1 481 948 374 ₸ ▲ +1,2%»: the days before and the growth, written as in the rest of the page. */
function Was({ now, before, format }: { now: number; before: number; format: (v: number) => string }) {
  const t = useT()
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span>{t('sales.was', { v: format(before) })}</span>
      <GrowthText value={growth(now, before)} />
    </span>
  )
}

const METRIC_TITLE: Record<SalesMetric, string> = {
  amount: 'sales.chAmount',
  promoAmount: 'sales.chPromo',
  tipAmount: 'sales.chTips',
}

/** Sasha's three charts by city or by division, each place with its growth. */
function PlaceCharts({ data }: { data: SalesReportDto }) {
  const t = useT()
  const titleOf = usePlaceTitle()
  const [place, setPlace] = useState<ChartPlace>('city')
  const rows = groupSales(data, place, [])
  const bars = (metric: SalesMetric): PlaceBar[] =>
    rows.map((row) => ({ id: row.id, label: titleOf(place, row.name), now: row.now[metric], before: row.before[metric] }))
  return (
    <section className="flex flex-col gap-3" data-testid="sales-places-charts">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[18px] font-extrabold text-ink-900">{t('sales.byPlaceTitle')}</h2>
        <div
          className="hairline inline-grid grid-cols-2 gap-1 rounded-md border bg-paper-hover p-1"
          role="group"
          aria-label={t('sales.byPlaceAria')}
          data-testid="sales-chart-by"
        >
          {(['city', 'division'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={place === value}
              onClick={() => setPlace(value)}
              className={`h-9 rounded px-4 text-[13px] font-bold transition-colors ${
                place === value ? 'bg-paper-card text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-900'
              }`}
            >
              {t(`subst.by.${value}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {SALES_METRICS.map((metric) => (
          <SalesPlaceChart key={metric} title={t(METRIC_TITLE[metric])} bars={bars(metric)} testid={`sales-chart-${metric}`} />
        ))}
      </div>
    </section>
  )
}

/** How the three figures went day by day: up or down at a glance. */
function DayCharts({ data }: { data: SalesReportDto }) {
  const t = useT()
  const points: CoveragePoint[] = data.daily.map((day) => ({
    date: day.date,
    values: { amount: day.amount, promo: day.promoAmount, tips: day.tipAmount },
  }))
  if (points.length < 2) {
    return (
      <p className="card p-4 text-[13px] text-ink-500" data-testid="sales-few-days">
        {t('sales.fewDays')}
      </p>
    )
  }
  return (
    <section className="flex flex-col gap-3" data-testid="sales-day-charts">
      <h2 className="text-[18px] font-extrabold text-ink-900">{t('sales.byDayTitle')}</h2>
      <ChartCard title={t('sales.chDayAmount')}>
        <CoverageChart
          title={t('sales.chDayAmount')}
          points={points}
          series={[{ key: 'amount', label: t('sales.sAmount'), color: COVERAGE_SECONDARY, format: formatKzt }]}
        />
      </ChartCard>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard title={t('sales.chDayPromo')}>
          <CoverageChart
            title={t('sales.chDayPromo')}
            points={points}
            series={[{ key: 'promo', label: t('sales.sPromo'), color: COVERAGE_ACCENT, format: formatKzt }]}
          />
        </ChartCard>
        <ChartCard title={t('sales.chDayTips')}>
          <CoverageChart
            title={t('sales.chDayTips')}
            points={points}
            series={[{ key: 'tips', label: t('sales.sTips'), color: COVERAGE_ACCENT, format: formatKzt }]}
          />
        </ChartCard>
      </div>
    </section>
  )
}

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="card min-w-0 p-4 sm:p-5">
      <h3 className="mb-3 text-[15px] font-bold text-ink-900">{title}</h3>
      {children}
    </div>
  )
}
