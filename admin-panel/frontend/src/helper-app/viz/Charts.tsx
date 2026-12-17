// Two small charts that answer a question each (owner's notes 17.12.2026: the form of a KPI card follows its question).
// DailyBars: «растёт ли выручка по дням?» — this period's days over the same days before (grey).
// Stack: «из чего складывается?» — shares in one bar with the numbers spelled out under it, never colour alone.

import type { HelperDay } from '../api'
import { money } from '../format'

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const short = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number)
  return `${d} ${MONTHS[m - 1]}`
}

export function DailyBars({ days }: { days: HelperDay[] }) {
  if (days.length < 2) return null
  const max = Math.max(1, ...days.map((d) => Math.max(d.amount, d.amountBefore)))
  const w = 100 / days.length
  const best = days.reduce((a, d) => (d.amount > a.amount ? d : a), days[0])
  return (
    <figure className="hs-bars" aria-label={`Выручка по дням: больше всего ${short(best.day)}, ${money(best.amount)}`}>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="presentation">
        {days.map((d, i) => {
          const hb = (d.amountBefore / max) * 38
          const hn = (d.amount / max) * 38
          return (
            <g key={d.day}>
              <rect x={i * w + w * 0.12} width={w * 0.76} y={40 - hb} height={hb} fill="#e4e7ec" rx={0.6} />
              <rect x={i * w + w * 0.3} width={w * 0.4} y={40 - hn} height={hn} fill="var(--accent)" rx={0.6}>
                <title>{`${short(d.day)}: ${money(d.amount)}, раньше ${money(d.amountBefore)}`}</title>
              </rect>
            </g>
          )
        })}
      </svg>
      <figcaption>
        <span>{short(days[0].day)}</span>
        <span className="hs-legend">
          <i style={{ background: 'var(--accent)' }} /> этот период <i style={{ background: '#d0d5dd' }} /> раньше
        </span>
        <span>{short(days[days.length - 1].day)}</span>
      </figcaption>
    </figure>
  )
}

export interface Part {
  label: string
  value: number
  color: string
}

export function Stack({ parts, unit = '' }: { parts: Part[]; unit?: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0)
  if (total <= 0) return null
  return (
    <div className="hs-stack">
      <div className="bar" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}${unit}`).join(', ')}>
        {parts.filter((p) => p.value > 0).map((p) => (
          <span key={p.label} style={{ width: `${(p.value / total) * 100}%`, background: p.color }} />
        ))}
      </div>
      <ul>
        {parts.map((p) => (
          <li key={p.label}>
            <i style={{ background: p.color }} />
            <span>{p.label}</span>
            <b>{p.value.toLocaleString('ru-RU')}{unit}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A share against a mark: the bar is the share now, the tick is where it was before. */
export function Share({ now, before }: { now: number; before: number | null }) {
  const pct = (x: number) => `${Math.max(0, Math.min(100, x * 100))}%`
  return (
    <div className="hs-share" role="img" aria-label={`Сейчас ${Math.round(now * 100)}%${before != null ? `, было ${Math.round(before * 100)}%` : ''}`}>
      <span style={{ width: pct(now) }} />
      {before != null && <i style={{ left: pct(before) }} />}
    </div>
  )
}
