import { useMemo, useState } from 'react'
import { formatNum } from '@/mocks/fixtures'
import { axisTop, barLabel, chartBars, dayLabel, type ChartSpan } from './figures'
import type { PartnerDay } from './partner-api'

const SPANS: { value: ChartSpan; label: string }[] = [
  { value: 'month', label: '30 дней' },
  { value: 'all', label: 'Всё время' },
]
const MAX_LABELS = 5

/** How many people passed the course each day. One series: the heading names it, no legend. */
export function DaysChart({ days }: { days: PartnerDay[] }) {
  const [span, setSpan] = useState<ChartSpan>('month')
  const [picked, setPicked] = useState<number | null>(null)
  const bars = useMemo(() => chartBars(days, span), [days, span])
  const top = axisTop(Math.max(0, ...bars.map((bar) => bar.passed)))
  const step = Math.max(1, Math.ceil(bars.length / MAX_LABELS))
  const shown = picked === null ? undefined : bars[picked]
  const weekly = bars.some((bar) => bar.from !== bar.to)

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="partner-days">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="partner-days" className="text-[16px] font-bold text-ink-900">
          Прошли курс по {weekly ? 'неделям' : 'дням'}
        </h2>
        <div className="flex gap-1 rounded-lg bg-paper-input p-1" role="group" aria-label="Период">
          {SPANS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={span === item.value}
              className={`min-h-9 rounded-md px-3 text-[13px] font-semibold ${span === item.value ? 'bg-paper-card text-ink-900 shadow-card' : 'text-ink-500 hover:text-ink-800'}`}
              onClick={() => {
                setSpan(item.value)
                setPicked(null)
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {bars.length === 0 ? (
        <p className="py-12 text-center text-[13px] text-ink-500">
          Здесь появится график, когда фармацевты начнут проходить курс
        </p>
      ) : (
        <>
          <div className="mt-5 flex gap-2">
            <div className="num flex h-44 flex-col justify-between text-right text-[11px] leading-none text-ink-500" aria-hidden="true">
              {[top, top / 2, 0].map((value) => (
                <span key={value}>{formatNum(value)}</span>
              ))}
            </div>
            <div className="relative min-w-0 flex-1" onPointerLeave={() => setPicked(null)}>
              <div className="pointer-events-none absolute inset-x-0 top-0 flex h-44 flex-col justify-between" aria-hidden="true">
                {[0, 1, 2].map((line) => (
                  <span key={line} className="h-px bg-ink-100" />
                ))}
              </div>
              <div className="relative flex h-44 items-end">
                {bars.map((bar, index) => (
                  <button
                    key={bar.from}
                    type="button"
                    className="flex h-full min-w-0 flex-1 items-end justify-center px-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-course-passed"
                    aria-label={`${barLabel(bar)}: прошли ${bar.passed}, начали ${bar.started}`}
                    onPointerEnter={() => setPicked(index)}
                    onFocus={() => setPicked(index)}
                    onClick={() => setPicked(index)}
                  >
                    <span
                      className={`block w-full max-w-6 rounded-t-[4px] bg-course-passed ${picked !== null && picked !== index ? 'opacity-45' : ''}`}
                      style={{ height: `${(bar.passed * 100) / top}%`, minHeight: bar.passed > 0 ? 3 : 0 }}
                    />
                  </button>
                ))}
              </div>
              {shown && picked !== null && (
                <div
                  role="status"
                  className="pointer-events-none absolute top-0 z-10 w-32 rounded-lg bg-ink-900 px-3 py-2 text-[12px] leading-5 text-white shadow-elevated"
                  // Beside the bar, on the side with more room, so neither the bar nor the heading is covered.
                  style={
                    picked < bars.length / 2
                      ? { left: `calc(${((picked + 1) * 100) / bars.length}% + 6px)` }
                      : { right: `calc(${((bars.length - picked) * 100) / bars.length}% + 6px)` }
                  }
                >
                  <div className="text-white/70">{barLabel(shown)}</div>
                  <div>
                    Прошли <b className="num">{formatNum(shown.passed)}</b>
                  </div>
                  <div>
                    Начали <b className="num">{formatNum(shown.started)}</b>
                  </div>
                </div>
              )}
              <div className="mt-2 flex text-[11px] text-ink-500" aria-hidden="true">
                {bars.map((bar, index) =>
                  index % step === 0 ? (
                    <span key={bar.from} className="overflow-visible whitespace-nowrap" style={{ width: `${(step * 100) / bars.length}%` }}>
                      {index + step > bars.length && bars.length > step ? '' : dayLabel(bar.from)}
                    </span>
                  ) : null,
                )}
              </div>
            </div>
          </div>
          <details className="mt-3 text-[13px]">
            <summary className="inline-flex min-h-9 cursor-pointer items-center font-semibold text-ink-500 hover:text-ink-800">
              Показать числами
            </summary>
            <div className="scrollbar-thin mt-2 max-h-64 overflow-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-[12px] text-ink-500">
                    <th className="py-1.5 font-semibold">{weekly ? 'Неделя' : 'День'}</th>
                    <th className="py-1.5 text-right font-semibold">Начали</th>
                    <th className="py-1.5 text-right font-semibold">Прошли</th>
                  </tr>
                </thead>
                <tbody>
                  {[...bars].reverse().map((bar) => (
                    <tr key={bar.from} className="border-t border-ink-100">
                      <td className="py-1.5">{barLabel(bar)}</td>
                      <td className="num py-1.5 text-right">{formatNum(bar.started)}</td>
                      <td className="num py-1.5 text-right">{formatNum(bar.passed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  )
}
