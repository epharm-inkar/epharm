// The top of «Отчёт по промо-товарам»: what Sasha asked first («какие промо товары хорошо идут, какие нет») and, as the
// chart left to us, which substitutions and cross-sells end in a sale. Each line is a bar of the same measure, and a click
// opens that product in the table below.

import { useT } from '@/i18n'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import type { PromoProductRowDto } from '@/lib/api-types'
import { qtyRu } from './pharmacistReport'
import { bestOffers, bestSellers, conversion, promoTotals, worstSellers } from './promoProductsReport'
import { TrendText } from './PromoTrend'

interface Bar {
  key: string
  promoId: string
  title: string
  /** 0..1 of the longest bar of the card. */
  share: number
  value: string
  note: string
  trend?: PromoProductRowDto
}

interface Props {
  rows: PromoProductRowDto[]
  comparable: boolean
  onPick: (promoId: string) => void
}

export function PromoLeaders({ rows, comparable, onPick }: Props) {
  const t = useT()
  const best = bestSellers(rows)
  const worst = worstSellers(rows)
  const offers = bestOffers(rows)
  const totals = promoTotals(rows)
  const topAmount = Math.max(1, ...best.map((row) => row.amount))
  const worstTop = Math.max(1, ...worst.map((row) => row.amount))
  const topDone = Math.max(1, ...offers.map((item) => item.offer.done))
  const salesBar = (row: PromoProductRowDto, top: number): Bar => ({
    key: row.id,
    promoId: row.id,
    title: row.title,
    share: row.amount / top,
    value: formatKzt(row.amount),
    note: t('pp.barNote', { n: qtyRu(row.packs), p: formatNum(row.pharmacies) }),
    trend: row,
  })
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-3" data-testid="pp-leaders">
      <BarCard
        testId="pp-best"
        title={t('pp.best')}
        hint={t('pp.bestHint')}
        empty={t('pp.bestEmpty')}
        bars={best.map((row) => salesBar(row, topAmount))}
        comparable={comparable}
        onPick={onPick}
      />
      <BarCard
        testId="pp-worst"
        title={t('pp.worst')}
        hint={t('pp.worstHint', { n: formatNum(totals.unsold), m: formatNum(totals.products) })}
        empty={t('pp.bestEmpty')}
        bars={worst.map((row) => salesBar(row, worstTop))}
        comparable={comparable}
        onPick={onPick}
      />
      <BarCard
        testId="pp-offers-best"
        title={t('pp.offersBest')}
        hint={t('pp.offersBestHint')}
        empty={t('pp.offersBestEmpty')}
        bars={offers.map(({ promo, offer }) => {
          const pct = conversion(offer.shown, offer.done)
          return {
            key: offer.ruleId,
            promoId: promo.id,
            title: promo.title,
            share: offer.done / topDone,
            value: t('pp.offerDoneShort', { n: formatNum(offer.done) }),
            note: t(offer.kind === 'substitution' ? 'pp.barSub' : 'pp.barCross', {
              v: offer.trigger || t('pp.noTrigger'),
              s: formatNum(offer.shown),
              c: pct === null ? '' : `${pct}%`,
            }),
          }
        })}
        comparable={comparable}
        onPick={onPick}
      />
    </div>
  )
}

function BarCard({
  testId,
  title,
  hint,
  empty,
  bars,
  comparable,
  onPick,
}: {
  testId: string
  title: string
  hint: string
  empty: string
  bars: Bar[]
  comparable: boolean
  onPick: (promoId: string) => void
}) {
  const t = useT()
  return (
    <section className="card min-w-0 p-4 sm:p-5" data-testid={testId} aria-label={title}>
      <h3 className="text-[15px] font-bold text-ink-900">{title}</h3>
      <p className="mb-3 text-[12px] leading-5 text-ink-500">{hint}</p>
      {bars.length === 0 ? (
        <p className="text-[13px] text-ink-500">{empty}</p>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {bars.map((bar, i) => (
            <li key={bar.key}>
              <button
                type="button"
                onClick={() => onPick(bar.promoId)}
                title={t('pp.pickHint')}
                className="group block w-full rounded-md text-left focus-visible:outline focus-visible:outline-2"
              >
                <span className="flex items-baseline gap-2 text-[13px]">
                  <span className="num w-5 shrink-0 text-[11px] font-bold text-ink-400">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-bold text-ink-900 group-hover:underline">{bar.title}</span>
                  <span className="num shrink-0 font-bold text-ink-900">{bar.value}</span>
                </span>
                <span className="mt-1 flex items-center gap-2 pl-7">
                  <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-ink-100">
                    <span
                      className="block h-full rounded-full bg-brand-green-500"
                      style={{ width: `${Math.max(bar.share > 0 ? 2 : 0, Math.round(bar.share * 100))}%` }}
                    />
                  </span>
                </span>
                <span className="mt-0.5 flex flex-wrap gap-x-2 pl-7 text-[11px] text-ink-500">
                  <span className="[overflow-wrap:anywhere]">{bar.note}</span>
                  {bar.trend && <TrendText row={bar.trend} comparable={comparable} compact />}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
