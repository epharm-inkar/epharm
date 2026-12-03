// «Аналитика» — обзорный экран HQ-команды (admin §3.2).
// 01.12.2026 (владелец: «супер непонятно всё… для всего хотел бы выбирать промежуток»): один период для всей
// страницы (дни Алматы, ?from=&to= в адресе), графики по дням, один и тот же счёт «продано по подсказке» во всех
// блоках (раньше плитка 590 без архивных правил, журнал 674 со всеми), блок «Как считаются цифры» для команды.
// 01.12.2026 вечером (владелец): продажи промо-товаров по чекам (сколько, на какую сумму, какая доля), «за 2 минуты»
// и медиану времени до продажи убрали отовсюду, панель периода прилипает к верху при прокрутке.
// Порядок: период → промо-товары → кассы на связи → фармацевты в ePharm → подсказки (цифры, графики, как считаем) → топы → журнал.

import { useState, type ReactNode } from 'react'
import { Button, Empty, HelpTip, IconButton, Input, Metric, PageHeader, SectionCard } from '@/ui'
import {
  IconBox,
  IconCheck,
  IconChevLeft,
  IconChevRight,
  IconEye,
  IconPharmacist,
  IconPharmacy,
  IconReconcile,
  IconRules,
} from '@/ui/icons'
import { useDashboardSummary, useRecommendationAnalytics } from '@/lib/queries/dashboard'
import type { DashboardSummaryDto, PromoSalesDto } from '@/lib/api-types'
import { describeError } from '@/lib/describeError'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import { useT } from '@/i18n'
import {
  CoverageChart,
  COVERAGE_ACCENT,
  COVERAGE_SECONDARY,
  type CoveragePoint,
} from '@/features/pharmacists/CoverageChart'
import { PharmacistsUsage } from './PharmacistsUsage'
import { SubstitutionSellers } from './SubstitutionSellers'
import { TillsOnline } from './TillsOnline'
import {
  PRESETS,
  daysBetween,
  matchingPreset,
  presetPeriod,
  ruDay,
  useAnalyticsPeriod,
  type AnalyticsPeriod,
} from './analyticsPeriod'

export default function DashboardPage() {
  const t = useT()
  const { period, today, setPeriod } = useAnalyticsPeriod()
  const { data: s, isFetching, isError, error, refetch } = useDashboardSummary(period)

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('an.title')} subtitle={t('an.subtitle')} />

      <PeriodBar period={period} today={today} onChange={setPeriod} />

      {/* Продажи промо-товаров по чекам: главное для команды, сразу под периодом */}
      {s?.promo && <PromoBlock p={s.promo} />}

      {/* Сколько касс с ePharm выходили на связь и какая доля аптек это (владелец, 02.12.2026) */}
      <TillsOnline period={period} />

      {/* Сколько фармацевтов работают с ePharm (те же данные, что вкладка «Покрытие»); графики за период */}
      <PharmacistsUsage period={period} />

      {!s && (
        <div role={isError ? 'alert' : 'status'} data-testid="dash-summary-state">
          <Empty
            title={isError ? t('dash.errTitle') : t('dash.loading')}
            body={isError ? describeError(error) : undefined}
            icon={<IconReconcile size={26} />}
            action={isError ? (
              <Button onClick={() => refetch()} disabled={isFetching}>{t('common.retry')}</Button>
            ) : undefined}
          />
        </div>
      )}

      {s && isError && (
        <div role="alert" className="hairline flex items-center gap-3 rounded-md border bg-accent-warning/10 px-4 py-2 text-[12px] font-semibold text-ink-700">
          <span>{t('common.staleWarn', { e: describeError(error) })}</span>
          <Button size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching}>
            {t('common.retry')}
          </Button>
        </div>
      )}

      {s && <HintsBlock s={s} />}

      {/* Кто сколько замен сделал и кто использует их лучше (владелец, 03.12.2026) */}
      <SubstitutionSellers period={period} />

      {/* Журнал: каждый показ и каждая позиция чека за тот же период */}
      <RecommendationsSection period={period} />
    </div>
  )
}

/** Presets and two dates; the line under them names the exact days, so nobody guesses what «30 дней» means. */
function PeriodBar({
  period,
  today,
  onChange,
}: {
  period: AnalyticsPeriod
  today: string
  onChange: (next: AnalyticsPeriod) => void
}) {
  const t = useT()
  const active = matchingPreset(period, today)
  return (
    <section
      className="card sticky -top-4 z-20 flex flex-col gap-2 p-2.5 shadow-md sm:gap-3 sm:p-4"
      aria-label={t('an.periodAria')}
      data-testid="an-period"
    >
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2 sm:gap-y-3">
        <div
          className="scrollbar-thin -mx-1 flex w-full gap-1.5 overflow-x-auto px-1 sm:mx-0 sm:w-auto sm:flex-wrap sm:px-0"
          role="group"
          aria-label={t('an.periodAria')}
        >
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active === preset.id}
              data-testid={`an-preset-${preset.id}`}
              onClick={() => onChange(presetPeriod(preset.id, today))}
              className={`h-9 shrink-0 whitespace-nowrap rounded-md border px-3 text-[13px] font-bold transition-colors ${
                active === preset.id
                  ? 'border-ink-900 bg-ink-900 text-white'
                  : 'hairline bg-paper-card text-ink-700 hover:bg-paper-hover'
              }`}
            >
              {t(preset.labelKey)}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-500">
            {t('an.from')}
            <Input
              type="date"
              value={period.from}
              max={today}
              data-testid="an-from"
              onChange={(e) => e.target.value && onChange({ from: e.target.value, to: period.to })}
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] font-semibold text-ink-500">
            {t('an.to')}
            <Input
              type="date"
              value={period.to}
              max={today}
              data-testid="an-to"
              onChange={(e) => e.target.value && onChange({ from: period.from, to: e.target.value })}
            />
          </label>
        </div>
      </div>
      <p className="hidden text-[12px] font-semibold text-ink-500 sm:block" data-testid="an-period-line">
        {t('an.periodLine', {
          from: ruDay(period.from),
          to: ruDay(period.to),
          n: daysBetween(period.from, period.to),
        })}
      </p>
    </section>
  )
}

/** A share in %: one decimal, two below 1% (24 of 74 579 tips is 0,03%, not «0%»). */
const pct = (part: number, whole: number) => {
  if (whole <= 0) return 0
  const value = (part * 100) / whole
  const digits = value > 0 && value < 1 ? 100 : 10
  return Math.round(value * digits) / digits
}
const pctRu = (value: number) => `${value.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}%`

/** Tips of the period: the figures, the charts by day, how they are counted, then the tops. */
function HintsBlock({ s }: { s: DashboardSummaryDto }) {
  const t = useT()
  const daily = s.daily ?? []
  const points: CoveragePoint[] = daily.map((day) => ({
    date: day.date,
    values: {
      shown: day.shown,
      sold: day.sold,
      conv: pct(day.sold, day.shown),
    },
  }))
  return (
    <section className="flex flex-col gap-4" data-testid="an-hints">
      <BlockTitle title={t('an.hintsTitle')} sub={t('an.hintsSub')} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4" data-testid="dash-summary-kpis">
        <Metric
          label={t('an.mShown')}
          value={formatNum(s.impressions)}
          accent="ink"
          icon={<IconEye size={16} />}
          help={t('an.hShown')}
        />
        <Metric
          label={t('an.mSold')}
          value={formatNum(s.accepts)}
          sub={t('an.soldSub', { v: pct(s.accepts, s.impressions).toLocaleString('ru-RU') })}
          accent="green"
          icon={<IconCheck size={16} />}
          help={t('an.hSold')}
        />
        <Metric
          label={t('an.mRevenue')}
          value={formatKzt(s.revenue ?? 0)}
          accent="amber"
          icon={<IconBox size={16} />}
          help={t('an.hRevenue')}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="an-small-kpis">
        <MiniKpi
          label={t('an.mPharmacies')}
          value={formatNum(s.pharmacies ?? 0)}
          help={t('an.hPharmacies')}
          icon={<IconPharmacy size={14} />}
        />
        <MiniKpi
          label={t('an.mPaid')}
          value={formatKzt(s.paidOut)}
          note={t('an.paidMeta', { v: formatKzt(s.pendingPayout) })}
          help={t('an.hPaid')}
        />
      </div>

      {points.length >= 2 ? (
        <div className="flex flex-col gap-4" data-testid="an-charts">
          <ChartCard title={t('an.chShown')}>
            <CoverageChart
              title={t('an.chShownAria')}
              points={points}
              series={[{ key: 'shown', label: t('an.sShown'), color: COVERAGE_SECONDARY }]}
            />
          </ChartCard>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ChartCard title={t('an.chSold')}>
              <CoverageChart
                title={t('an.chSoldAria')}
                points={points}
                series={[{ key: 'sold', label: t('an.sSold'), color: COVERAGE_ACCENT }]}
              />
            </ChartCard>
            <ChartCard title={t('an.chConv')}>
              <CoverageChart
                title={t('an.chConvAria')}
                points={points}
                series={[{ key: 'conv', label: t('an.sConv'), color: COVERAGE_ACCENT, format: pctRu }]}
              />
            </ChartCard>
          </div>
        </div>
      ) : (
        <p className="card p-4 text-[13px] text-ink-500" data-testid="an-few-days">
          {t('an.fewDays')}
        </p>
      )}

      <HowCounted />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title={t('an.topRules')} subtitle={t('an.topRulesSub')}>
          <TopList
            rows={(s.topRules ?? []).map((r) => ({
              id: r.id,
              primary: r.label,
              secondary: t('an.topRulesRow', { n: formatNum(r.accepts) }),
              value: pctRu(r.convRate),
            }))}
            testid="dash-top-rules"
            emptyIcon={<IconRules size={22} />}
          />
        </SectionCard>
        <SectionCard title={t('an.topPharm')} subtitle={t('an.topPharmSub')}>
          <TopList
            rows={(s.topPharmacies ?? []).map((p) => ({
              id: p.id,
              primary: p.name,
              secondary: p.city,
              value: formatNum(p.rulesAccepted),
            }))}
            testid="dash-top-pharmacies"
            emptyIcon={<IconPharmacist size={22} />}
          />
        </SectionCard>
        <SectionCard title={t('an.topProd')} subtitle={t('an.topProdSub')}>
          <TopList
            rows={(s.topProducts ?? []).map((p) => ({
              id: p.id,
              primary: p.name,
              secondary: '',
              value: formatKzt(p.revenue),
            }))}
            testid="dash-top-products"
            emptyIcon={<IconBox size={22} />}
          />
        </SectionCard>
      </div>
    </section>
  )
}

/** Every sale of the active promo products by receipts: how many, for how much, what share of all receipts. */
function PromoBlock({ p }: { p: PromoSalesDto }) {
  const t = useT()
  const packs = Math.round(p.packs)
  const points: CoveragePoint[] = (p.daily ?? []).map((day) => ({
    date: day.date,
    values: {
      packs: Math.round(day.packs),
      amount: day.amount,
      share: pct(day.promoReceipts, day.receipts),
    },
  }))
  return (
    <section className="flex flex-col gap-4" data-testid="an-promo">
      <BlockTitle title={t('an.promoTitle')} sub={t('an.promoSub', { n: formatNum(p.activePromos) })} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" data-testid="an-promo-kpis">
        <Metric
          label={t('an.pPacks')}
          value={formatNum(packs)}
          sub={t('an.pPacksSub', { n: formatNum(p.promoReceipts) })}
          accent="green"
          icon={<IconBox size={16} />}
          help={t('an.hpPacks')}
        />
        <Metric
          label={t('an.pAmount')}
          value={formatKzt(p.amount)}
          sub={t('an.pAmountSub', { v: pct(p.amount, p.revenue).toLocaleString('ru-RU') })}
          accent="amber"
          icon={<IconCheck size={16} />}
          help={t('an.hpAmount')}
        />
        <Metric
          label={t('an.pShare')}
          value={pctRu(pct(p.promoReceipts, p.receipts))}
          sub={t('an.pShareSub', { n: formatNum(p.promoReceipts), total: formatNum(p.receipts) })}
          accent="blue"
          icon={<IconRules size={16} />}
          help={t('an.hpShare')}
        />
        <Metric
          label={t('an.pBonus')}
          value={formatKzt(p.bonus)}
          accent="ink"
          icon={<IconPharmacist size={16} />}
          help={t('an.hpBonus')}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="an-promo-small">
        <MiniKpi label={t('an.pPharmacies')} value={formatNum(p.pharmacies)} icon={<IconPharmacy size={14} />} />
        <MiniKpi label={t('an.pPharmacists')} value={formatNum(p.pharmacists)} icon={<IconPharmacist size={14} />} />
        <MiniKpi label={t('an.pRevenue')} value={formatKzt(p.revenue)} />
      </div>
      {points.length >= 2 && (
        <div className="flex flex-col gap-4" data-testid="an-promo-charts">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ChartCard title={t('an.chPromoPacks')}>
              <CoverageChart
                title={t('an.chPromoPacks')}
                points={points}
                series={[{ key: 'packs', label: t('an.sPacks'), color: COVERAGE_ACCENT }]}
              />
            </ChartCard>
            <ChartCard title={t('an.chPromoAmount')}>
              <CoverageChart
                title={t('an.chPromoAmount')}
                points={points}
                series={[{ key: 'amount', label: t('an.sAmount'), color: COVERAGE_SECONDARY, format: formatKzt }]}
              />
            </ChartCard>
          </div>
          <ChartCard title={t('an.chPromoShare')}>
            <CoverageChart
              title={t('an.chPromoShare')}
              points={points}
              series={[{ key: 'share', label: t('an.sShare'), color: COVERAGE_ACCENT, format: pctRu }]}
            />
          </ChartCard>
        </div>
      )}
    </section>
  )
}

function BlockTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mt-2">
      <h2 className="text-[18px] font-extrabold text-ink-900">{title}</h2>
      <p className="text-[13px] text-ink-500">{sub}</p>
    </div>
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

/** The rules behind every figure, in plain words: the team reads them here instead of asking. */
function HowCounted() {
  const t = useT()
  const lines = ['an.how1', 'an.how2', 'an.how3', 'an.how4', 'an.how5', 'an.how6']
  return (
    <section className="card p-4 sm:p-5" data-testid="an-how">
      <h3 className="mb-3 text-[15px] font-bold text-ink-900">{t('an.howTitle')}</h3>
      <ul className="grid grid-cols-1 gap-x-8 gap-y-2.5 md:grid-cols-2">
        {lines.map((key) => (
          <li key={key} className="flex gap-2 text-[13px] leading-5 text-ink-700">
            <span aria-hidden className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-brand-green-700" />
            <span>{t(key)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Точное дата/время события (дд.мм чч:мм:сс). Рендерим в ЛОКАЛЬНОМ поясе зрителя (без фиксации
 * timeZone): кто из какого региона открыл админку — у того и пояс. Бэкенд отдаёт UTC (ISO с 'Z'),
 * браузер сам переводит в местное время.
 */
function fmtWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function MiniKpi({
  label,
  value,
  help,
  note,
  icon,
}: {
  label: string
  value: string
  help?: string
  note?: string
  icon?: ReactNode
}) {
  return (
    <div className="hairline flex min-w-0 items-center justify-between gap-3 rounded-md border bg-paper-card px-4 py-3">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-500">
          {icon}
          <span className="min-w-0 break-words">{label}</span>
          {help && <HelpTip topic={label}>{help}</HelpTip>}
        </div>
        {note && <div className="mt-0.5 text-[11px] text-ink-400">{note}</div>}
      </div>
      <div className="num whitespace-nowrap text-[18px] font-bold text-ink-900">{value}</div>
    </div>
  )
}

/** Журнал показов и продаж (V032): каждая подсказка и каждая позиция чека за период страницы. */
function RecommendationsSection({ period }: { period: AnalyticsPeriod }) {
  const t = useT()
  // Another period starts the journal from its first page: the page number belongs to one period.
  const periodKey = `${period.from}/${period.to}`
  const [paging, setPaging] = useState({ periodKey, page: 0 })
  const page = paging.periodKey === periodKey ? paging.page : 0
  const setPage = (next: number) => setPaging({ periodKey, page: next })
  const {
    data: a,
    isFetching,
    isError,
    error,
    refetch,
  } = useRecommendationAnalytics(page, JOURNAL_PAGE_SIZE, period)
  const log = a?.log ?? []
  // Fallback-поля сохраняют UI рабочим во время rolling deploy, если новый frontend
  // на несколько секунд попал на старый backend без метаданных пагинации.
  const pageSize = a?.pageSize ?? JOURNAL_PAGE_SIZE
  const totalElements = a?.totalElements ?? log.length
  const totalPages = a?.totalPages ?? (log.length > 0 ? 1 : 0)
  const effectivePage = a?.page ?? page
  const rangeFrom = totalElements > 0 ? effectivePage * pageSize + 1 : 0
  const rangeTo = Math.min((effectivePage + 1) * pageSize, totalElements)

  if (!a) {
    return (
      <SectionCard title={t('an.jTitle')} subtitle={t('an.jSub')}>
        <div role={isError ? 'alert' : 'status'}>
          <Empty
            title={isError ? t('recan.errTitle') : t('recan.loading')}
            body={isError ? describeError(error) : undefined}
            icon={<IconEye size={22} />}
            action={
              isError ? (
                <Button onClick={() => refetch()} disabled={isFetching}>
                  {t('common.retry')}
                </Button>
              ) : undefined
            }
          />
        </div>
      </SectionCard>
    )
  }

  return (
    <SectionCard title={t('an.jTitle')} subtitle={t('an.jSub')} help={t('help.recan.journal')}>
      {isError && (
        <div
          role="alert"
          className="hairline mb-4 flex items-center gap-3 rounded-md border bg-accent-warning/10 px-4 py-2 text-[12px] font-semibold text-ink-700"
        >
          <span>{t('common.staleWarn', { e: describeError(error) })}</span>
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            {t('common.retry')}
          </Button>
        </div>
      )}
      <p className="mb-4 text-[12px] text-ink-500" data-testid="recan-amount-note">{t('an.jNote')}</p>

      {log.length === 0 ? (
        <Empty title={t('recan.empty')} icon={<IconEye size={22} />} />
      ) : (
        <div>
          <div className={`overflow-x-auto ${isFetching ? 'opacity-70' : ''}`}>
            <table className="w-full text-[13px]" data-testid="recan-table">
              <thead className="hairline border-b">
                <tr className="text-left text-[11px] font-bold uppercase tracking-[0.06em] text-ink-500">
                  <th className="py-2.5 pr-3">{t('recan.colTime')}</th>
                  <th className="py-2.5 pr-3">{t('recan.colKind')}</th>
                  <th className="py-2.5 pr-3">{t('recan.colWhat')}</th>
                  <th className="py-2.5 pr-3">{t('recan.colPharmacy')}</th>
                  <th className="py-2.5 pr-3">{t('recan.colPharmacist')}</th>
                  <th className="py-2.5 text-right">{t('recan.colAmount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {log.map((e) => (
                  <tr
                    key={`${e.type}-${e.id}`}
                    data-testid={`recan-row-${e.id}`}
                    className="hover:bg-paper-hover"
                  >
                    <td className="num whitespace-nowrap py-2.5 pr-3 text-[11px] text-ink-500">
                      {fmtWhen(e.at)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className={`chip ${e.type === 'sale'
                        ? e.receiptStatus === 'refund' ? 'chip-amber' : 'chip-green'
                        : 'chip-blue'}`}>
                        {e.type === 'sale'
                          ? e.receiptStatus === 'refund' ? t('recan.kindRefund') : t('recan.kindSale')
                          : t('recan.kindShow')}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-extrabold text-ink-900">
                        {e.title}
                        {e.type === 'show' && e.converted && (
                          <span className="chip chip-green ml-2 whitespace-nowrap font-normal">
                            {t('recan.kindSale')}
                          </span>
                        )}
                      </div>
                      {e.type === 'show' && e.triggerName && (
                        <div className="text-[11px] text-ink-500">
                          {t('recan.chose', { n: e.triggerName })}
                        </div>
                      )}
                      {e.type === 'sale' && e.units != null && (
                        <div
                          className="text-[11px] text-ink-500"
                          data-testid={`recan-units-${e.id}`}
                        >
                          {t('recan.units', { n: e.units })}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-ink-600">{e.pharmacyName}</td>
                    <td className="py-2.5 pr-3">
                      <div
                        className={
                          e.pharmacistName === '—' ? 'font-semibold text-red-600' : 'text-ink-600'
                        }
                      >
                        {e.pharmacistName === '—' ? t('recan.sellerUnknown') : e.pharmacistName}
                      </div>
                      {e.type === 'sale' && e.pharmacistSource === 'posm_internal' && (
                        <div className="text-[11px] text-ink-500">{t('recan.sellerInternal')}</div>
                      )}
                      {e.type === 'sale' && e.pharmacistSource === 'standardn_name_match' && (
                        <div className="text-[11px] font-semibold text-green-700">
                          {t('recan.sellerNameMatch')}
                        </div>
                      )}
                      {e.type === 'sale' && e.pharmacistSource === 'standardn_explicit_mapping' && (
                        <span
                          className="chip chip-green"
                          title="Явное правило HQ для USER_ID Standard-N"
                        >
                          Standard-N: правило
                        </span>
                      )}
                      {e.type === 'sale' && e.pharmacistSource === 'standardn_rps_binding' && (
                        <span
                          className="chip chip-green"
                          title="ИИН или полное имя совпали с пользователем Стандарт-Н на этой кассе"
                        >
                          Сопоставлен через ePharm
                        </span>
                      )}
                      {e.type === 'sale' && e.pharmacistSource === 'standardn_unmapped' && (
                        <div className="text-[11px] font-semibold text-amber-700">
                          {t('recan.sellerUnmapped')}
                        </div>
                      )}
                    </td>
                    <td className="num py-2.5 text-right font-bold text-ink-900">
                      {formatKzt(e.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <JournalPagination
            page={effectivePage}
            totalPages={totalPages}
            totalElements={totalElements}
            rangeFrom={rangeFrom}
            rangeTo={rangeTo}
            disabled={isFetching}
            onChange={setPage}
          />
        </div>
      )}
    </SectionCard>
  )
}

const JOURNAL_PAGE_SIZE = 50

function journalPageNumbers(page: number, totalPages: number): number[] {
  const visible = Math.min(5, totalPages)
  const start = Math.max(0, Math.min(page - 2, totalPages - visible))
  return Array.from({ length: visible }, (_, index) => start + index)
}

function JournalPagination({
  page,
  totalPages,
  totalElements,
  rangeFrom,
  rangeTo,
  disabled,
  onChange,
}: {
  page: number
  totalPages: number
  totalElements: number
  rangeFrom: number
  rangeTo: number
  disabled: boolean
  onChange: (page: number) => void
}) {
  const t = useT()
  if (totalElements === 0) return null

  return (
    <nav
      className="hairline flex flex-wrap items-center justify-between gap-3 border-t pt-3"
      aria-label={t('recan.pagination')}
      data-testid="recan-pagination"
    >
      <div className="text-[12px] text-ink-500">
        {t('recan.range', { from: rangeFrom, to: rangeTo, total: totalElements })}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <IconButton
          tip={t('recan.prev')}
          aria-label={t('recan.prev')}
          disabled={disabled || page <= 0}
          onClick={() => onChange(page - 1)}
        >
          <IconChevLeft size={16} />
        </IconButton>
        {journalPageNumbers(page, totalPages).map((value) => (
          <button
            key={value}
            type="button"
            className={`h-8 min-w-8 rounded-md px-2 text-[12px] font-bold ${
              value === page
                ? 'bg-ink-900 text-white'
                : 'text-ink-600 hover:bg-paper-hover hover:text-ink-900'
            }`}
            aria-label={t('recan.goPage', { page: value + 1 })}
            aria-current={value === page ? 'page' : undefined}
            disabled={disabled}
            onClick={() => onChange(value)}
          >
            {value + 1}
          </button>
        ))}
        <IconButton
          tip={t('recan.next')}
          aria-label={t('recan.next')}
          disabled={disabled || page + 1 >= totalPages}
          onClick={() => onChange(page + 1)}
        >
          <IconChevRight size={16} />
        </IconButton>
        <span className="ml-2 whitespace-nowrap text-[11px] text-ink-400">
          {t('recan.page', { page: page + 1, total: Math.max(1, totalPages) })}
        </span>
      </div>
    </nav>
  )
}

interface TopRow {
  id: string
  primary: string
  secondary: string
  value: string
}

function TopList({
  rows,
  testid,
  emptyIcon,
}: {
  rows: TopRow[]
  testid: string
  emptyIcon: React.ReactNode
}) {
  const t = useT()
  if (rows.length === 0) {
    return <Empty title={t('common.noData')} icon={emptyIcon} />
  }
  return (
    <ul className="flex flex-col" data-testid={testid}>
      {rows.map((r, i) => (
        <li
          key={r.id}
          data-testid={`${testid}-${r.id}`}
          className="hairline flex items-center gap-3 border-b py-2.5 last:border-b-0"
        >
          <span className="num w-5 text-[12px] font-bold text-ink-400">{i + 1}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-extrabold text-ink-900">{r.primary}</div>
            {r.secondary && <div className="truncate text-[11px] text-ink-500">{r.secondary}</div>}
          </div>
          <span className="num text-[13px] font-extrabold text-brand-green-700">{r.value}</span>
        </li>
      ))}
    </ul>
  )
}
