// Packs now against the same number of days before: green up, red down, words when there is nothing to compare.

import { useT } from '@/i18n'
import type { PromoProductRowDto } from '@/lib/api-types'
import { qtyRu } from './pharmacistReport'
import { trendOf } from './promoProductsReport'

export function TrendText({
  row,
  comparable,
  compact = false,
}: {
  row: PromoProductRowDto
  comparable: boolean
  compact?: boolean
}) {
  const t = useT()
  const trend = trendOf(row, comparable)
  const before = t('pp.trendBefore', { n: qtyRu(row.prevPacks) })
  if (trend.kind === 'none') return compact ? null : <span className="text-ink-400">—</span>
  if (trend.kind === 'new') {
    return (
      <span className="font-semibold text-recommendation-green" title={before}>
        {t('pp.trendNew')}
      </span>
    )
  }
  const { pct } = trend
  const tone = pct > 0 ? 'text-recommendation-green' : pct < 0 ? 'text-surface-danger-strong' : 'text-ink-500'
  const arrow = pct > 0 ? '↑' : pct < 0 ? '↓' : '='
  return (
    <span className={`num whitespace-nowrap font-semibold ${tone}`} title={before} data-testid="pp-trend">
      {arrow} {pct > 0 ? '+' : ''}
      {pct}%{compact ? '' : <span className="block text-[11px] font-medium text-ink-500">{before}</span>}
    </span>
  )
}
