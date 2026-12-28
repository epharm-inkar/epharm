import { useParams } from 'react-router-dom'
import { useComplaints, useCourse, useOverview, useReport, useTasks, type View } from '../api'
import { change, money, percent, period, plural, share, stars } from '../format'
import { placeOf } from '../groups'
import { Go } from '../nav'
import { Change, Failed, Skeleton } from '../ui'
import { ComplaintLine } from './Voice'
import { TaskLine } from './Tasks'

export function PharmacyPage({ view }: { view: View }) {
  const { id = '' } = useParams()
  // The pharmacy's own report is asked with its own scope; the server checks that it belongs to who is asking.
  const mine: View = { role: 'pharmacy', id }
  const q = useOverview(mine)
  const report = useReport(mine)
  const complaints = useComplaints(mine)
  const tasks = useTasks(mine)
  const course = useCourse(mine, q.data?.course?.id)
  if (q.isPending) return <><h1>Аптека № {id}</h1><Skeleton rows={8} /></>
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const p = q.data.pharmacies[0]
  if (!p) return <><h1>Аптека № {id}</h1><p>Продаж этой аптеки в Стандарт-Н ещё нет.</p></>
  const left = course.data?.people.filter((x) => x.state !== 'passed') ?? []
  const open = complaints.data?.filter((c) => c.signal.status !== 'resolved') ?? []
  const live = tasks.data?.filter((t) => !t.cancelled && t.accepted < t.total) ?? []
  const gaps = [...(report.data?.gaps.stopped ?? []).map((g) => ({ g, why: 'перестал продаваться' })), ...(report.data?.gaps.missing ?? []).map((g) => ({ g, why: 'не продаётся, хотя есть у большинства' }))]
  return (
    <>
      {view.role !== 'pharmacy' && <Go to="network?by=pharmacy" className="link back">Все аптеки</Go>}
      <h1>Аптека № {p.profileId}</h1>
      <p className="muted lead">
        {placeOf(p)}. {p.manager ? `МАС ${p.manager}` : 'МАС не указан'}{p.division ? `, дивизион ${p.division}` : ''}
      </p>
      <section className="week" aria-label="Неделя в цифрах">
        <div className="big">
          <b className="num">{money(p.figures.amount)}</b>
          <span><Change value={change(p.figures.amount, p.figures.amountBefore)} /> за {period(q.data.from, q.data.to)}</span>
        </div>
        <dl>
          <div>
            <dt>Рейтинг 2ГИС</dt><dd className="num">{stars(p.rating?.rating)}</dd>
            <dd className="sub">{p.rating ? <a href={`https://2gis.kz/firm/${p.rating.firmId}/tab/reviews`} target="_blank" rel="noreferrer">{p.rating.reviewsMonth ? `плохих ${p.rating.negativeMonth} из ${p.rating.reviewsMonth} за месяц` : 'за месяц отзывов нет'}</a> : 'карточки в 2ГИС не нашли'}</dd>
          </div>
          <div><dt>Средний чек</dt><dd className="num">{p.figures.receipts ? money(p.figures.amount / p.figures.receipts) : '—'}</dd><dd className="sub">чеков <Change value={change(p.figures.receipts, p.figures.receiptsBefore)} quiet /></dd></div>
          <div><dt>Прошли курс</dt><dd className="num">{percent(share(p.coursePassed, p.coursePeople))}</dd><dd className="sub">{p.coursePassed} из {p.coursePeople}</dd></div>
        </dl>
      </section>
      <div className="head"><h2>Задания</h2><Go to={`tasks/new?pharmacy=${p.profileId}`} className="btn">Дать задание</Go></div>
      {live.length ? <ul className="list">{live.map((t) => <TaskLine key={t.id} t={t} />)}</ul> : <p className="muted">Открытых заданий нет.</p>}
      <h2>Жалобы</h2>
      {open.length ? <ul className="list">{open.map((c) => <ComplaintLine key={c.signal.id} c={c} />)}</ul> : <p className="muted">Открытых жалоб нет.</p>}
      <h2>Кто не прошёл курс</h2>
      {q.data.course && <p className="muted">{`«${q.data.course.name}»`}</p>}
      {left.length ? (
        <ul className="list plain">{left.map((x) => <li key={x.name}><b>{x.name}</b><span className="muted">{x.state === 'started' ? `начат, ${x.progress}%` : 'не начат'}</span></li>)}</ul>
      ) : <p className="muted">{q.data.course ? 'Прошли все.' : 'Курсов не назначено.'}</p>}
      <h2>Товары, которых не хватает</h2>
      {report.isPending ? <Skeleton rows={4} /> : gaps.length ? (
        <ul className="list plain">{gaps.map(({ g, why }) => <li key={`${why}${g.productId}`}><span><b>{g.name}</b><small>{why}</small></span><span className="muted">обычно {money(g.weeklyPerPharmacy)} в неделю</span></li>)}</ul>
      ) : <p className="muted">Весь основной ассортимент продаётся.</p>}
      {gaps.length > 0 && <p className="muted">{gaps.length} {plural(gaps.length, 'товар', 'товара', 'товаров')} из тех, что продаёт большинство аптек сети.</p>}
    </>
  )
}
