// The period of the Analytics pages: presets, two dates and the exact days. Shared by «Аналитика» and the report by
// pharmacist, which read the same ?from=&to=.

import { Input } from '@/ui'
import { useT } from '@/i18n'
import { PRESETS, daysBetween, matchingPreset, presetPeriod, ruDay, type AnalyticsPeriod } from './analyticsPeriod'

/** Presets and two dates; the line under them names the exact days, so nobody guesses what «30 дней» means. */
export function PeriodBar({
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
