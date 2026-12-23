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
import { almatyToday, ruDay, useAnalyticsPeriod } from './analyticsPeriod'
import { percentRu } from './pharmacistUsage'
import { GrowthText } from './SalesGrowth'
import { SalesList } from './SalesList'
import { usePlaceTitle } from './placeTitle'
import { SalesPlaceChart, type PlaceBar } from './SalesPlaceChart'
import {
  epharmGrowthReliable,
  groupNetwork,
  groupSales,
  growth,
  networkTotals,
  salesTotals,
  withoutBefore,
  SALES_METRICS,
  type SalesMetric,
} from './salesReport'

const CHART_PLACES = ['city', 'division', 'manager'] as const
type ChartPlace = (typeof CHART_PLACES)[number]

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
  const net = data.network ?? null
  const netGrowth = net?.complete === true
  const epharmOk = epharmGrowthReliable(data)
  const own = salesTotals(data, [])
  const whole = net ? networkTotals(net) : null
  const amount = whole ? { now: whole.now.amount, before: whole.before.amount } : { now: own.now.amount, before: own.before.amount }
  const promo = whole
    ? { now: whole.now.promoAmount, before: whole.before.promoAmount }
    : { now: own.now.promoAmount, before: own.before.promoAmount }
  const receipts = whole ? { now: whole.now.receipts, before: whole.before.receipts } : { now: own.now.receipts, before: own.before.receipts }
  const share = amount.now > 0 ? Math.round((promo.now * 1000) / amount.now) / 10 : null
  const missing = data.missingDays + data.previousMissingDays
  return (
    <>
      <SourceNote data={data} netGrowth={netGrowth} epharmOk={epharmOk} />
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
          value={formatKzt(amount.now)}
          meta={<Was now={amount.now} before={amount.before} format={formatKzt} ok={netGrowth} />}
          accent="amber"
          icon={<IconBox size={16} />}
          help={t(whole ? 'sales.hAmountNet' : 'sales.hAmount')}
        />
        <Metric
          label={t('sales.mPromo')}
          value={formatKzt(promo.now)}
          sub={share === null ? undefined : t('sales.shareSub', { v: percentRu(share) })}
          meta={<Was now={promo.now} before={promo.before} format={formatKzt} ok={netGrowth} />}
          accent="green"
          icon={<IconCheck size={16} />}
          help={t(whole ? 'sales.hPromoNet' : 'sales.hPromo')}
        />
        <Metric
          label={t('sales.mTips')}
          value={formatKzt(own.now.tipAmount)}
          sub={t('sales.tipsSub', { n: formatNum(own.now.tipSold) })}
          meta={<Was now={own.now.tipAmount} before={own.before.tipAmount} format={formatKzt} ok={epharmOk} />}
          accent="blue"
          icon={<IconReconcile size={16} />}
          help={t('sales.hTips')}
        />
        <Metric
          label={t('sales.mReceipts')}
          value={formatNum(receipts.now)}
          sub={t('sales.sellersSub', { n: formatNum(own.sellers) })}
          meta={<Was now={receipts.now} before={receipts.before} format={formatNum} ok={netGrowth} />}
          accent="ink"
          icon={<IconPharmacy size={16} />}
          help={t(whole ? 'sales.hReceiptsNet' : 'sales.hReceipts')}
        />
      </div>
      <PlaceCharts data={data} netGrowth={netGrowth} epharmOk={epharmOk} />
      <DayCharts data={data} />
      <SalesList data={epharmOk ? data : withoutBefore(data)} fetching={fetching} />
      <ul className="flex flex-col gap-1.5 text-[12px] leading-5 text-ink-500" data-testid="sales-rules">
        <li>{t(whole ? 'sales.ruleAmountNet' : 'sales.ruleAmount')}</li>
        <li>{t(whole ? 'sales.rulePromoNet' : 'sales.rulePromo')}</li>
        <li>{t('sales.ruleTips')}</li>
        <li>{t('sales.ruleList')}</li>
        <li>{t('sales.ruleGrowth')}</li>
      </ul>
    </>
  )
}

/** Where every figure comes from, and why a growth is missing: said on the page, not left for people to guess. */
function SourceNote({ data, netGrowth, epharmOk }: { data: SalesReportDto; netGrowth: boolean; epharmOk: boolean }) {
  const t = useT()
  const net = data.network ?? null
  const cov = data.coverage
  const lines: string[] = []
  if (net) {
    lines.push(t('sales.srcNet', { from: ruDay(net.from), to: ruDay(net.to), pf: ruDay(net.previousFrom), pt: ruDay(net.previousTo) }))
    if (!netGrowth) {
      lines.push(
        t('sales.srcNetLoading', {
          n: formatNum(net.heldDays + net.previousHeldDays),
          d: formatNum(net.days * 2),
        }),
      )
    }
  } else {
    lines.push(t('sales.srcNone'))
  }
  if (cov?.nowPct != null && cov?.beforePct != null) {
    lines.push(t('sales.srcCoverage', { now: percentRu(cov.nowPct), before: percentRu(cov.beforePct) }))
  }
  if (!epharmOk) lines.push(t('sales.srcNoEpharmGrowth'))
  return (
    <div
      role="note"
      className={`hairline flex flex-col gap-1 rounded-md border px-4 py-2 text-[12px] leading-5 text-ink-700 ${
        netGrowth ? 'bg-paper-hover' : 'bg-accent-warning/10 font-semibold'
      }`}
      data-testid="sales-source"
    >
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </div>
  )
}

/** «было 1 481 948 374 ₸ ▲ +1,2%»: the days before and the growth; no growth when the days before are not comparable. */
function Was({ now, before, format, ok }: { now: number; before: number; format: (v: number) => string; ok: boolean }) {
  const t = useT()
  if (!ok) return <span>{t('sales.noGrowth')}</span>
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

/** Sasha's three charts by city, division or manager (МАС), each place with its growth when it is honest. */
function PlaceCharts({ data, netGrowth, epharmOk }: { data: SalesReportDto; netGrowth: boolean; epharmOk: boolean }) {
  const t = useT()
  const titleOf = usePlaceTitle()
  const [place, setPlace] = useState<ChartPlace>('city')
  const net = data.network ?? null
  const own = groupSales(data, place, [])
  const netRows = net ? groupNetwork(net, place) : null
  const bars = (metric: SalesMetric): PlaceBar[] => {
    if (metric !== 'tipAmount' && netRows) {
      const key = metric === 'amount' ? 'amount' : 'promoAmount'
      return netRows.map((row) => ({
        id: row.id,
        label: titleOf(place, row.id),
        now: row.now[key],
        before: netGrowth ? row.before[key] : 0,
      }))
    }
    const ok = metric === 'tipAmount' ? epharmOk : false
    return own.map((row) => ({ id: row.id, label: titleOf(place, row.name), now: row.now[metric], before: ok ? row.before[metric] : 0 }))
  }
  return (
    <section className="flex flex-col gap-3" data-testid="sales-places-charts">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[18px] font-extrabold text-ink-900">{t('sales.byPlaceTitle')}</h2>
        <div
          className="hairline inline-grid grid-cols-3 gap-1 rounded-md border bg-paper-hover p-1"
          role="group"
          aria-label={t('sales.byPlaceAria')}
          data-testid="sales-chart-by"
        >
          {CHART_PLACES.map((value) => (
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

/**
 * How the three figures went day by day. Sales and promo of the whole network from Standard-N (today is not there:
 * the day is not over); tips from ePharm, whose today is marked as not over yet.
 */
function DayCharts({ data }: { data: SalesReportDto }) {
  const t = useT()
  const net = data.network ?? null
  // Sales and promo: the Standard-N days (today is not among them); tips: ePharm's own days.
  const sales: CoveragePoint[] = net
    ? net.daily.map((d) => ({ date: d.date, values: { amount: d.amount, promo: d.promoAmount } }))
    : data.daily.map((d) => ({ date: d.date, values: { amount: d.amount, promo: d.promoAmount } }))
  const tips: CoveragePoint[] = data.daily.map((d) => ({ date: d.date, values: { tips: d.tipAmount } }))
  const points = sales.length >= tips.length ? sales : tips
  if (points.length < 2) {
    return (
      <p className="card p-4 text-[13px] text-ink-500" data-testid="sales-few-days">
        {t('sales.fewDays')}
      </p>
    )
  }
  const today = almatyToday()
  return (
    <section className="flex flex-col gap-3" data-testid="sales-day-charts">
      <h2 className="text-[18px] font-extrabold text-ink-900">{t('sales.byDayTitle')}</h2>
      {data.to >= today && (
        <p className="text-[12px] text-ink-500" data-testid="sales-today-note">
          {t(net ? 'sales.todayNet' : 'sales.todayOwn')}
        </p>
      )}
      <ChartCard title={t('sales.chDayAmount')}>
        <CoverageChart
          title={t('sales.chDayAmount')}
          points={sales}
          series={[{ key: 'amount', label: t('sales.sAmount'), color: COVERAGE_SECONDARY, format: formatKzt }]}
        />
      </ChartCard>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard title={t('sales.chDayPromo')}>
          <CoverageChart
            title={t('sales.chDayPromo')}
            points={sales}
            series={[{ key: 'promo', label: t('sales.sPromo'), color: COVERAGE_ACCENT, format: formatKzt }]}
          />
        </ChartCard>
        <ChartCard title={t('sales.chDayTips')}>
          <CoverageChart
            title={t('sales.chDayTips')}
            points={tips}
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
