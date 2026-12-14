import { growth, money, signed, tone } from './format'
import type { HelperReport } from './helperApi'

function Spark({ now, before }: { now: number[]; before: number[] }) {
  const w = 120
  const h = 34
  const all = [...now, ...before].filter((v) => v > 0)
  if (now.length < 2 || !all.length) return null
  const max = Math.max(...all)
  const min = Math.min(...all)
  const rng = max - min || 1
  const path = (vals: number[]) =>
    vals
      .map((v, i) => `${i ? 'L' : 'M'}${((i / (vals.length - 1)) * w).toFixed(1)} ${(h - 3 - ((v - min) / rng) * (h - 6)).toFixed(1)}`)
      .join(' ')
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="helper-spark">
      {before.some((v) => v > 0) && <path d={path(before)} className="helper-spark-before" />}
      <path d={path(now)} className="helper-spark-now" />
    </svg>
  )
}

/** Sales, receipts, average receipt and promo: this period, the change, a line of days against the days before. */
export function Kpis({ report }: { report: HelperReport }) {
  const t = report.totals
  const check = t.receipts ? t.amount / t.receipts : 0
  const checkBefore = t.receiptsBefore ? t.amountBefore / t.receiptsBefore : 0
  const share = t.amount ? (t.promoAmount / t.amount) * 100 : 0
  const days = report.daily
  const tiles = [
    { label: 'Продажи', value: money(t.amount), g: growth(t.amount, t.amountBefore), now: days.map((d) => d.amount), before: days.map((d) => d.amountBefore) },
    { label: 'Чеки', value: t.receipts.toLocaleString('ru-RU'), g: growth(t.receipts, t.receiptsBefore), now: days.map((d) => d.receipts), before: [] },
    { label: 'Средний чек', value: money(check), g: growth(check, checkBefore), now: [], before: [] },
    {
      label: 'Промо-товары',
      value: money(t.promoAmount),
      g: growth(t.promoAmount, t.promoAmountBefore),
      note: `${share.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}% продаж`,
      now: [],
      before: [],
    },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((k) => (
        <div key={k.label} className="helper-kpi">
          <div className="text-[12px] font-semibold text-ink-500">{k.label}</div>
          <div className="mt-1 text-[22px] font-bold leading-tight tracking-[-0.01em] text-ink-900 sm:text-[24px]">{k.value}</div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className={`helper-delta tone-${report.complete ? tone(k.g) : 'none'}`}>
              {report.complete ? signed(k.g) : 'нет сравнения'}
            </span>
            {'note' in k && k.note ? <span className="truncate text-[12px] text-ink-400">{k.note}</span> : null}
            <Spark now={k.now} before={k.before} />
          </div>
        </div>
      ))}
    </div>
  )
}
