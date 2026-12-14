// The growth of a figure to as many days right before: green up, red down, a dash when there was nothing to compare with.

import { useT } from '@/i18n'
import { growthRu } from './salesReport'

export function GrowthText({ value, className = '' }: { value: number | null; className?: string }) {
  const t = useT()
  if (value === null) {
    return (
      <span className={`num text-[12px] text-ink-400 ${className}`} title={t('sales.noBefore')}>
        —
      </span>
    )
  }
  const tone = value > 0 ? 'text-green-700' : value < 0 ? 'text-red-600' : 'text-ink-500'
  return (
    <span className={`num whitespace-nowrap text-[12px] font-bold ${tone} ${className}`}>
      <span aria-hidden>{value > 0 ? '▲ ' : value < 0 ? '▼ ' : ''}</span>
      {growthRu(value)}
    </span>
  )
}
