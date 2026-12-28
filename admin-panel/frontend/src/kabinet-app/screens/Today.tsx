// The first page: how the week went, and what to do about it. The list of things to do is the point of the page.

import { useOverview, type Overview, type View } from '../api'
import { change, count, day, money, percent, period, plural, share, stars, weekday } from '../format'
import { rowsOf, total } from '../groups'
import { Go, viewKey } from '../nav'
import { Change, Failed, Skeleton } from '../ui'

export function Today({ view }: { view: View }) {
  const q = useOverview(view)
  if (q.isPending) return <><h1>Сегодня</h1><Skeleton rows={8} /></>
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const d = q.data
  const all = total(d.pharmacies)
  return (
    <>
      <h1>{d.scope.title}</h1>
      <p className="muted lead">
        {d.scope.pharmacies} {plural(d.scope.pharmacies, 'аптека', 'аптеки', 'аптек')}. Продажи за {period(d.from, d.to)}, сравнение с {period(d.previousFrom, d.previousTo)}
      </p>

      <section className="week" aria-label="Неделя в цифрах">
        <div className="big">
          <b className="num">{money(d.totals.amount)}</b>
          <span><Change value={change(d.totals.amount, d.totals.amountBefore)} /> к прошлой неделе</span>
        </div>
        <Bars d={d} />
        <dl>
          <div><dt>Рейтинг 2ГИС</dt><dd className="num">{stars(all.rating)}</dd><dd className="sub">{all.negative} из {all.reviews} отзывов за месяц плохие</dd></div>
          <div><dt>Прошли курс</dt><dd className="num">{percent(all.course)}</dd><dd className="sub">{d.course ? `«${d.course.name}»` : 'курсов не назначено'}</dd></div>
          <div><dt>Открытые жалобы</dt><dd className={`num ${d.openComplaints ? 'bad' : ''}`}>{d.openComplaints}</dd><dd className="sub">{all.late ? `и ${all.late} ${plural(all.late, 'просроченное задание', 'просроченных задания', 'просроченных заданий')}` : 'просроченных заданий нет'}</dd></div>
        </dl>
      </section>

      <section aria-label="Что сделать">
        <h2>Что сделать</h2>
        {d.todo.length === 0 ? (
          <p className="done">Срочного нет: жалобы закрыты, задания в срок.</p>
        ) : (
          <ul className="list todo">
            {d.todo.map((t) => (
              <li key={`${t.to}|${t.title}`} className={t.urgent ? 'urgent' : ''}>
                <span><b>{t.title}</b><small>{t.text}</small></span>
                <Go to={t.to} className="btn" label={`${t.action}: ${t.title}`}>{t.action}</Go>
              </li>
            ))}
          </ul>
        )}
      </section>

      {d.scope.role !== 'pharmacy' && <Below d={d} />}
    </>
  )
}

function Bars({ d }: { d: Overview }) {
  const top = Math.max(1, ...d.daily.flatMap((x) => [x.amount, x.amountBefore]))
  return (
    <figure className="bars">
      <div className="plot">
        {d.daily.map((x) => (
          <div key={x.day} className="bar" title={`${day(x.day)}: ${money(x.amount)}, неделей раньше ${money(x.amountBefore)}`}>
            <span className="col">
              <i style={{ height: `${(x.amount / top) * 100}%` }} />
              <em style={{ bottom: `${(x.amountBefore / top) * 100}%` }} />
            </span>
            <small>{weekday(x.day)}</small>
          </div>
        ))}
      </div>
      <figcaption>Столбик: эта неделя, чёрточка: прошлая</figcaption>
    </figure>
  )
}

/** The people or the pharmacies right below: the director sees division heads, they see managers, a manager sees pharmacies. */
function Below({ d }: { d: Overview }) {
  const level = d.scope.role === 'director' ? 'division' : d.scope.role === 'division' ? 'manager' : 'pharmacy'
  const rows = rowsOf(d.pharmacies, level)
  const sorted = [...rows].sort((a, b) => (a.change ?? 0) - (b.change ?? 0))
  const shown = level === 'pharmacy' ? sorted.slice(0, 8) : sorted
  const title = level === 'division' ? 'Дивизионеры' : level === 'manager' ? 'МАС' : 'Аптеки'
  return (
    <section>
      <div className="head">
        <h2>{title}</h2>
        <Go to={`network?by=${level}`} className="link">Вся таблица</Go>
      </div>
      <p className="muted">Сначала те, у кого продажи просели сильнее.</p>
      <ul className="list people">
        {shown.map((r) => (
          <li key={r.id}>
            <Go to={r.view.role === 'pharmacy' ? `pharmacy/${r.id}` : `?as=${encodeURIComponent(viewKey(r.view))}`}>
              <span className="grow"><b>{r.title}</b><small>{r.sub}</small></span>
              <span className="fact"><b className="num">{money(r.amount)}</b><small><Change value={r.change} /></small></span>
              <span className="fact wide"><b className="num">{stars(r.rating)}</b><small>рейтинг</small></span>
              <span className="fact wide"><b className="num">{percent(share(r.coursePassed, r.coursePeople))}</b><small>курс</small></span>
              <span className="fact wide"><b className={`num ${r.complaints ? 'bad' : ''}`}>{count(r.complaints)}</b><small>{plural(r.complaints, 'жалоба', 'жалобы', 'жалоб')}</small></span>
            </Go>
          </li>
        ))}
      </ul>
    </section>
  )
}
