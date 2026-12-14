// A chart of one figure by city or division (Sasha, 14.12.2026: «с разбивками по городам и дивизионам с оценкой прироста
// каждого»): a bar for the chosen days, a thin grey bar for as many days before, and the growth beside it. The name
// stands above its bars, so a long city name never squeezes them on a phone.

import { useState } from 'react'
import { useT } from '@/i18n'
import { formatKzt } from '@/mocks/fixtures'
import { GrowthText } from './SalesGrowth'
import { growth } from './salesReport'

export interface PlaceBar {
  id: string
  label: string
  now: number
  before: number
}

/** Ten places fit a card without scrolling; the rest open on request. */
const FIRST = 10

export function SalesPlaceChart({ title, bars, testid }: { title: string; bars: PlaceBar[]; testid: string }) {
  const t = useT()
  const [all, setAll] = useState(false)
  const sorted = [...bars].sort((a, b) => b.now - a.now || a.label.localeCompare(b.label, 'ru'))
  const visible = all ? sorted : sorted.slice(0, FIRST)
  const max = Math.max(1, ...sorted.map((b) => Math.max(b.now, b.before)))
  const width = (value: number) => `${Math.max(value > 0 ? 0.5 : 0, (value * 100) / max)}%`
  return (
    <figure className="card min-w-0 p-4 sm:p-5" data-testid={testid}>
      <figcaption className="mb-1 text-[15px] font-bold text-ink-900">{title}</figcaption>
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-500" aria-hidden>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-sm bg-brand-green-600" />
          {t('sales.legendNow')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1 w-4 rounded-sm bg-ink-400" />
          {t('sales.legendBefore')}
        </span>
      </div>
      {visible.length === 0 ? (
        <p className="text-[13px] text-ink-500">{t('sales.noData')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((bar) => (
            <li
              key={bar.id}
              data-testid={`${testid}-${bar.id || 'none'}`}
              aria-label={t('sales.barAria', {
                n: bar.label,
                v: formatKzt(bar.now),
                b: formatKzt(bar.before),
              })}
            >
              <div className="mb-1 flex items-baseline justify-between gap-2 text-[12px]">
                <span className="min-w-0 truncate font-bold text-ink-900" title={bar.label}>
                  {bar.label}
                </span>
                <span className="flex shrink-0 items-baseline gap-2">
                  <span className="num font-bold text-ink-900">{formatKzt(bar.now)}</span>
                  <GrowthText value={growth(bar.now, bar.before)} />
                </span>
              </div>
              <div className="flex flex-col gap-0.5" aria-hidden>
                <div className="h-2.5 rounded-sm bg-ink-100">
                  <div className="h-2.5 rounded-sm bg-brand-green-600" style={{ width: width(bar.now) }} />
                </div>
                <div className="h-1 rounded-sm bg-ink-50">
                  <div className="h-1 rounded-sm bg-ink-400" style={{ width: width(bar.before) }} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {sorted.length > FIRST && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mt-3 min-h-9 text-[13px] font-bold text-brand-green-700 hover:underline"
        >
          {all ? t('sales.showFirst', { n: FIRST }) : t('sales.showAll', { n: sorted.length })}
        </button>
      )}
    </figure>
  )
}
