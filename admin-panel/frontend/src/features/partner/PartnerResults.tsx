import { formatNum } from '@/mocks/fixtures'
import { DaysChart } from './DaysChart'
import { lessonRows, percent, plural, share } from './figures'
import type { PartnerReport } from './partner-api'
import { PlacesTable } from './PlacesTable'

/** «Результаты»: how many passed, day by day, where in the course and in which places. */
export function PartnerResults({ report }: { report: PartnerReport }) {
  return (
    <div className="flex flex-col gap-4">
      <Summary report={report} />
      <div className="grid gap-4 lg:grid-cols-2">
        <DaysChart key={report.programId} days={report.days} />
        <Lessons report={report} />
      </div>
      <PlacesTable key={`places-${report.programId}`} report={report} />
    </div>
  )
}

function Summary({ report }: { report: PartnerReport }) {
  const { assigned, started, passed } = report.counts
  const parts = [
    { label: 'Прошли', count: passed, tone: 'bg-course-passed' },
    { label: 'Проходят сейчас', count: started - passed, tone: 'bg-course-started' },
    { label: 'Ещё не начали', count: assigned - started, tone: 'bg-course-rest' },
  ]
  const facts = [
    { label: 'прошли за 7 дней', value: formatNum(report.passedWeek) },
    { label: 'начали за 7 дней', value: formatNum(report.startedWeek) },
    { label: 'средний балл теста', value: report.averageScore === null ? 'пока нет' : `${report.averageScore} из 100` },
    { label: plural(report.certificates, 'сертификат выдан', 'сертификата выдано', 'сертификатов выдано'), value: formatNum(report.certificates) },
  ]
  return (
    <section className="card p-4 sm:p-6" aria-label="Итоги курса">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="num text-[44px] font-extrabold leading-none tracking-[-0.02em] text-ink-900">
          {percent(passed, assigned)}
        </span>
        <span className="text-[15px] text-ink-600">
          {assigned === 0
            ? 'курс пока никому не назначен'
            : `прошли курс: ${formatNum(passed)} из ${formatNum(assigned)} ${plural(assigned, 'фармацевта', 'фармацевтов', 'фармацевтов')}`}
        </span>
      </div>
      <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full bg-ink-100" aria-hidden="true">
        {parts.map((part) =>
          part.count > 0 ? (
            <span key={part.label} className={`h-full ${part.tone}`} style={{ width: `${share(part.count, assigned)}%` }} />
          ) : null,
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-ink-700">
        {parts.map((part) => (
          <li key={part.label} className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-sm ${part.tone}`} aria-hidden="true" />
            {part.label} <b className="num text-ink-900">{formatNum(part.count)}</b>
          </li>
        ))}
      </ul>
      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-ink-100 pt-4 sm:grid-cols-4">
        {facts.map((fact) => (
          <div key={fact.label} className="flex flex-col-reverse justify-end">
            <dt className="text-[12.5px] leading-5 text-ink-500">{fact.label}</dt>
            <dd className="num text-[20px] font-bold leading-7 text-ink-900">{fact.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Lessons({ report }: { report: PartnerReport }) {
  const rows = lessonRows(report.lessons)
  return (
    <section className="card p-4 sm:p-5" aria-labelledby="partner-lessons">
      <h2 id="partner-lessons" className="text-[16px] font-bold text-ink-900">
        По урокам
      </h2>
      <p className="mt-1 text-[13px] text-ink-500">Сколько человек закончили каждый урок из тех, кто начал курс</p>
      {rows.length === 0 ? (
        <p className="py-10 text-center text-[13px] text-ink-500">В курсе пока нет уроков</p>
      ) : (
        <ol className="mt-4 flex flex-col gap-3.5">
          {rows.map((row) => (
            <li key={row.id}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 break-words font-semibold text-ink-900">
                  {row.number}. {row.title}
                </span>
                <span className="num shrink-0 font-bold text-ink-900">{formatNum(row.finished)}</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-course-rest" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-course-passed"
                  style={{ width: `${Math.min(100, share(row.finished, report.counts.started))}%` }}
                />
              </div>
              {row.averageScore !== null && (
                <p className="mt-1 text-[12px] text-ink-500">
                  Тест: в среднем {row.averageScore} из 100
                  {row.averageAttempts !== null &&
                    `, попыток в среднем ${row.averageAttempts.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}`}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
