// «Доля чеков с промо-товаром» and, right under it, «Чеки по нашей рекомендации» (Sasha, 03.12.2026: «вторым графиком…
// чтобы можно было кореляцию видеть»). Two charts of one card: the same days stand one under another and the pointer
// marks one day in both, so the two lines are compared without a second axis on one chart.

import { useState } from 'react'
import { useT } from '@/i18n'
import { formatNum } from '@/mocks/fixtures'
import {
  CoverageChart,
  COVERAGE_ACCENT,
  COVERAGE_SECONDARY,
  type CoveragePoint,
  type CoverageSeries,
} from '@/features/pharmacists/CoverageChart'
import { pctRu } from './chartFormat'

export function PromoTipsCharts({ points, tipReceipts }: { points: CoveragePoint[]; tipReceipts: number }) {
  const t = useT()
  const [hover, setHover] = useState<number | null>(null)
  const share: CoverageSeries[] = [
    { key: 'share', label: t('an.sShare'), color: COVERAGE_ACCENT, format: pctRu },
  ]
  const tips: CoverageSeries[] = [{ key: 'tipReceipts', label: t('an.sTipReceipts'), color: COVERAGE_SECONDARY }]
  // A shorter period may come while the pointer is still over the chart.
  const day = hover !== null && hover < points.length ? hover : null
  return (
    <div className="card min-w-0 p-4 sm:p-5" data-testid="an-promo-tips">
      <h3 className="mb-3 text-[15px] font-bold text-ink-900">{t('an.chPromoShare')}</h3>
      <CoverageChart
        title={t('an.chPromoShare')}
        points={points}
        series={share}
        peer={{ points, series: tips }}
        hover={day}
        onHover={setHover}
      />
      <h3 className="mt-5 text-[15px] font-bold text-ink-900">{t('an.chTipReceipts')}</h3>
      <p className="mb-3 text-[12px] text-ink-500">{t('an.chTipReceiptsSub', { n: formatNum(tipReceipts) })}</p>
      <CoverageChart
        title={t('an.chTipReceipts')}
        points={points}
        series={tips}
        peer={{ points, series: share }}
        hover={day}
        onHover={setHover}
      />
    </div>
  )
}
