// «Кабинет фармацевта»: who opens the cabinet, from where, which sections, and what breaks on their screens (INK-681).
// Until 22.12.2026 only sign-ins were stored, so the days before the counter are absent, not zero.

import { Button, Empty, Metric } from '@/ui'
import { IconPharmacy, IconReconcile, IconCheck } from '@/ui/icons'
import { describeError } from '@/lib/describeError'
import { useCabinetUsage, type PeriodParams } from '@/lib/queries/dashboard'
import type { CabinetUsageShareDto } from '@/lib/api-types'
import { useT } from '@/i18n'
import { formatNum } from '@/mocks/fixtures'
import { CoverageChart, COVERAGE_ACCENT } from '@/features/pharmacists/CoverageChart'
import { percentRu } from './pharmacistUsage'

const share = (part: number, whole: number) =>
  whole > 0 ? Math.round((part * 1000) / whole) / 10 : 0

const KNOWN = {
  section: ['home', 'earn', 'training', 'recommendations', 'certificates', 'profile', 'visits'],
  source: ['till', 'app', 'browser'],
  device: ['phone', 'desktop'],
} as const

function ShareList({
  title,
  kind,
  rows,
  people,
}: {
  title: string
  kind: keyof typeof KNOWN
  rows: CabinetUsageShareDto[]
  people: number
}) {
  const t = useT()
  if (!rows.length) return null
  return (
    <div className="card min-w-0 p-4 sm:p-5">
      <h3 className="mb-3 text-[15px] font-bold text-ink-900">{title}</h3>
      <ul className="flex flex-col gap-3">
        {rows.map((row) => {
          const known = (KNOWN[kind] as readonly string[]).includes(row.key)
          const part = share(row.people, people)
          return (
            <li key={row.key}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 break-words font-semibold text-ink-900">
                  {known ? t(`cab.${kind}.${row.key}`) : row.key}
                </span>
                <span className="num whitespace-nowrap text-ink-500">
                  {t('cab.peopleN', { n: formatNum(row.people) })} · {percentRu(part)}
                </span>
              </div>
              <div
                className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-900/10"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full"
                  style={{ width: `${Math.min(part, 100)}%`, background: COVERAGE_ACCENT }}
                />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function CabinetUsage({ period }: { period: PeriodParams }) {
  const t = useT()
  const query = useCabinetUsage(period)
  const data = query.data
  const last = data?.daily.at(-1)

  return (
    <section className="flex flex-col gap-4" data-testid="an-cabinet">
      <div className="mt-2">
        <h2 className="text-[18px] font-extrabold text-ink-900">{t('cab.title')}</h2>
        <p className="text-[13px] text-ink-500">{t('cab.subtitle')}</p>
      </div>
      {query.isError && data && (
        <p role="alert" className="text-[12px] font-semibold text-ink-700">
          {t('common.staleWarn', { e: describeError(query.error) })}
        </p>
      )}
      {!data ? (
        <div role={query.isError ? 'alert' : 'status'}>
          <Empty
            title={query.isError ? t('cab.errTitle') : t('cab.loading')}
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
      ) : !last || !data.people ? (
        <p className="card p-4 text-[13px] text-ink-500">{t('cab.empty')}</p>
      ) : (
        <>
          <div
            className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4"
            data-testid="an-cabinet-kpis"
          >
            <Metric
              label={t('cab.mPeople')}
              value={formatNum(data.people)}
              sub={t('cab.mPeopleSub', {
                p: percentRu(share(data.people, data.activePharmacists)),
                n: formatNum(data.activePharmacists),
              })}
              accent="amber"
              icon={<IconPharmacy size={16} />}
              help={t('cab.hPeople')}
            />
            <Metric
              label={t('cab.mVisits')}
              value={formatNum(data.visits)}
              accent="ink"
              icon={<IconCheck size={16} />}
              help={t('cab.hVisits')}
            />
            <Metric
              label={t('cab.mLast', { date: last.date.split('-').reverse().join('.') })}
              value={formatNum(last.people)}
              accent="ink"
              icon={<IconPharmacy size={16} />}
            />
          </div>
          {data.daily.length >= 2 && (
            <div className="card min-w-0 p-4 sm:p-5">
              <h3 className="mb-3 text-[15px] font-bold text-ink-900">{t('cab.chart')}</h3>
              <CoverageChart
                title={t('cab.chart')}
                points={data.daily.map((day) => ({
                  date: day.date,
                  values: { people: day.people },
                }))}
                series={[{ key: 'people', label: t('cab.sPeople'), color: COVERAGE_ACCENT }]}
              />
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <ShareList
              title={t('cab.sections')}
              kind="section"
              rows={data.sections}
              people={data.people}
            />
            <ShareList
              title={t('cab.sources')}
              kind="source"
              rows={data.sources}
              people={data.people}
            />
            <ShareList
              title={t('cab.devices')}
              kind="device"
              rows={data.devices}
              people={data.people}
            />
          </div>
          {data.errors.length > 0 && (
            <div className="card min-w-0 p-4 sm:p-5" data-testid="an-cabinet-errors">
              <h3 className="mb-3 text-[15px] font-bold text-ink-900">{t('cab.errors')}</h3>
              <ul className="flex flex-col gap-2 text-[13px]">
                {data.errors.map((row) => (
                  <li key={row.text} className="flex flex-wrap justify-between gap-x-4 gap-y-0.5">
                    <span className="min-w-0 break-all text-ink-900">
                      {row.text || t('cab.errorNoText')}
                    </span>
                    <span className="num text-ink-500">
                      {t('cab.errorSub', { n: formatNum(row.count), p: formatNum(row.people) })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  )
}
