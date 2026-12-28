// The first page: how the week went, and what to do about it.

import { ClipboardList, GraduationCap, MessageSquareWarning, PackageX, Star, TrendingDown } from 'lucide-react'
import { useOverview, type Overview, type View } from '../api'
import { change, day, money, percent, period, plural, share, stars, weekday } from '../format'
import { total } from '../groups'
import { Go } from '../nav'
import { Columns, Title } from '../parts'
import { Team } from '../team'
import { Change, Failed, Skeleton } from '../ui'

const ICON: Record<string, typeof Star> = { complaint: MessageSquareWarning, review: Star, task: ClipboardList, course: GraduationCap, product: PackageX, sales: TrendingDown }

export function Today({ view }: { view: View }) {
  const q = useOverview(view)
  if (q.isPending) return <><Title help="today">Сегодня</Title><p className="muted lead">Считаем неделю. После ночной загрузки продаж первый раз это занимает до минуты.</p><Skeleton rows={8} /></>
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const d = q.data
  const all = total(d.pharmacies)
  const more = d.totals.amount - d.totals.amountBefore
  return (
    <>
      <Title help="today">{d.scope.title}</Title>
      <p className="muted lead">
        {d.scope.pharmacies} {plural(d.scope.pharmacies, 'аптека', 'аптеки', 'аптек')}. Неделя {period(d.from, d.to)}, сравнение с {period(d.previousFrom, d.previousTo)}
      </p>

      <section className="panel week" aria-label="Неделя в цифрах">
        <div className="big">
          <span className="muted">Продажи за неделю</span>
          <b className="num">{money(d.totals.amount)}</b>
          <span><Change value={change(d.totals.amount, d.totals.amountBefore)} />, это на {money(Math.abs(more))} {more >= 0 ? 'больше' : 'меньше'} прошлой</span>
        </div>
        <Bars d={d} />
        <ul className="facts">
          <Fact to="products" title="Теряем на товарах" value={money(d.lost)} bad={d.lost > 0} sub={d.stoppedProducts ? `в неделю, перестали продаваться ${d.stoppedProducts}` : 'всё основное продаётся'} />
          <Fact to="voice" title="Открытые жалобы" value={String(d.openComplaints)} bad={d.openComplaints > 0} sub={d.openComplaints ? 'ждут решения' : 'все закрыты'} />
          <Fact to="voice?tab=rating" title="Рейтинг 2ГИС" value={stars(all.rating)} sub={`${all.negative} из ${all.reviews} отзывов за месяц плохие`} />
          <Fact to="learning" title="Обучение" value={percent(share(all.coursePassed, all.coursePeople))} sub={d.courses.length ? `курсов назначено: ${d.courses.length}` : 'курсов не назначено'} />
        </ul>
      </section>

      <section aria-label="Что сделать">
        <h2>Что сделать</h2>
        {d.todo.length === 0 ? <p className="panel">Срочного нет: жалобы закрыты, задания в срок.</p> : (
          <ul className="panel todo">
            {d.todo.map((t) => {
              const Icon = ICON[t.kind] ?? ClipboardList
              return (
                <li key={`${t.to}|${t.title}`} className={t.urgent ? 'urgent' : ''}>
                  <Icon size={22} aria-hidden="true" />
                  <span><b>{t.title}</b><small>{t.text}</small></span>
                  <Go to={t.to} className="btn" label={`${t.action}: ${t.title}`}>{t.action}</Go>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {d.scope.role !== 'pharmacy' && <Team d={d} view={view} />}
    </>
  )
}

const Fact = ({ to, title, value, sub, bad }: { to: string; title: string; value: string; sub: string; bad?: boolean }) => (
  <li><Go to={to}><span>{title}</span><b className={bad ? 'bad' : ''}>{value}</b><small>{sub}</small></Go></li>
)

function Bars({ d }: { d: Overview }) {
  return (
    <Columns tall note="Столбик: эта неделя, чёрточка: прошлая. Наведите на день" cols={d.daily.map((x) => ({
      key: x.day, label: weekday(x.day), value: x.amount, before: x.amountBefore, tip: `${day(x.day)}: ${money(x.amount)}, неделей раньше ${money(x.amountBefore)}`,
    }))} />
  )
}
