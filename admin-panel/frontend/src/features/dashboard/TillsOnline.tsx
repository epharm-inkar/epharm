// «Кассы ePharm на связи»: how many tills came online each day and what share of the pharmacies that is
// (owner, 02.12.2026: «сколько касс выходили в онлайн… я хочу видеть покрытие»). The page period sets the days of the
// charts; the tiles are always «now» and «today».

import { useState } from 'react'
import { Button, Empty, Metric } from '@/ui'
import { IconCheck, IconPharmacy, IconReconcile } from '@/ui/icons'
import { describeError } from '@/lib/describeError'
import { useTillPresence, type PeriodParams } from '@/lib/queries/dashboard'
import { useT } from '@/i18n'
import { formatNum } from '@/mocks/fixtures'
import {
  CoverageChart,
  COVERAGE_ACCENT,
  COVERAGE_SECONDARY,
  type CoveragePoint,
} from '@/features/pharmacists/CoverageChart'
import { percentRu } from './pharmacistUsage'
import { almatyToday } from './analyticsPeriod'

const share = (part: number, whole: number) =>
  whole > 0 ? Math.round((part * 1000) / whole) / 10 : 0

export function TillsOnline({ period }: { period: PeriodParams }) {
  const t = useT()
  const [today] = useState(() => almatyToday())
  const query = useTillPresence(period)
  const data = query.data

  const heading = (
    <div className="mt-2">
      <h2 className="text-[18px] font-extrabold text-ink-900">{t('tills.title')}</h2>
      <p className="text-[13px] text-ink-500">{t('tills.subtitle')}</p>
    </div>
  )

  if (!data) {
    return (
      <section className="flex flex-col gap-4" data-testid="an-tills">
        {heading}
        <div role={query.isError ? 'alert' : 'status'}>
          <Empty
            title={query.isError ? t('tills.errTitle') : t('tills.loading')}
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
      </section>
    )
  }

  const points: CoveragePoint[] = data.daily.map((day) => ({
    date: day.date,
    values: {
      tills: day.tills,
      pharmacies: day.pharmacies,
      coverage: share(day.pharmacies, day.activePharmacies),
    },
  }))
  const last = data.daily.at(-1)
  const lastIsToday = last?.date === today

  return (
    <section className="flex flex-col gap-4" data-testid="an-tills">
      {heading}
      {query.isError && (
        <div
          role="alert"
          className="hairline flex items-center gap-3 rounded-md border bg-accent-warning/10 px-4 py-2 text-[12px] font-semibold text-ink-700"
        >
          <span>{t('common.staleWarn', { e: describeError(query.error) })}</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => query.refetch()}
            disabled={query.isFetching}
          >
            {t('common.retry')}
          </Button>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4" data-testid="an-tills-kpis">
        <Metric
          label={t('tills.mNow')}
          value={formatNum(data.onlineNow)}
          sub={t('tills.mNowSub', { n: formatNum(data.pharmaciesNow) })}
          accent="green"
          icon={<IconReconcile size={16} />}
          help={t('tills.hNow')}
        />
        <Metric
          label={lastIsToday ? t('tills.mToday') : t('tills.mLast')}
          value={last ? formatNum(last.tills) : t('usage.unknown')}
          sub={last ? t('tills.mNowSub', { n: formatNum(last.pharmacies) }) : undefined}
          accent="ink"
          icon={<IconCheck size={16} />}
          help={t('tills.hDay')}
        />
        <Metric
          label={t('tills.mCoverage')}
          value={last ? percentRu(share(last.pharmacies, last.activePharmacies)) : t('usage.unknown')}
          sub={
            last
              ? t('tills.mCoverageSub', {
                  n: formatNum(last.pharmacies),
                  total: formatNum(last.activePharmacies),
                })
              : undefined
          }
          accent="amber"
          icon={<IconPharmacy size={16} />}
          help={t('tills.hCoverage')}
        />
      </div>
      {points.length >= 2 ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2" data-testid="an-tills-charts">
          <div className="card min-w-0 p-4 sm:p-5">
            <h3 className="mb-3 text-[15px] font-bold text-ink-900">{t('tills.chCount')}</h3>
            <CoverageChart
              title={t('tills.chCountAria')}
              points={points}
              series={[
                { key: 'tills', label: t('tills.sTills'), color: COVERAGE_ACCENT },
                { key: 'pharmacies', label: t('tills.sPharmacies'), color: COVERAGE_SECONDARY },
              ]}
            />
          </div>
          <div className="card min-w-0 p-4 sm:p-5">
            <h3 className="mb-3 text-[15px] font-bold text-ink-900">{t('tills.chShare')}</h3>
            <CoverageChart
              title={t('tills.chShareAria')}
              points={points}
              series={[
                { key: 'coverage', label: t('tills.sCoverage'), color: COVERAGE_ACCENT, format: percentRu },
              ]}
            />
          </div>
        </div>
      ) : (
        <p className="card p-4 text-[13px] text-ink-500" data-testid="an-tills-few">
          {t('tills.fewDays')}
        </p>
      )}
      <p className="text-[12px] text-ink-500" data-testid="an-tills-rule">
        {t('tills.rule')} {data.daily.some((day) => !day.exact) ? t('tills.ruleHistory') : ''}
        {lastIsToday ? ` ${t('tills.ruleToday')}` : ''}
      </p>
    </section>
  )
}
