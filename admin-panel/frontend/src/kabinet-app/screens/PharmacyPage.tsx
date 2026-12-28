import { useParams } from 'react-router-dom'
import { useComplaints, useLosses, useOverview, useShow, useTasks, type View } from '../api'
import { change, money, percent, period, share, stars } from '../format'
import { placeOf } from '../groups'
import { Go } from '../nav'
import { Title } from '../parts'
import { People } from '../team'
import { Change, Failed, Skeleton } from '../ui'
import { DEMO } from '../demo/on'
import { ExampleTiles } from './AllInOne'
import { ComplaintLine } from './Voice'
import { TaskLine } from './Tasks'

export function PharmacyPage({ view }: { view: View }) {
  const { id = '' } = useParams()
  // The pharmacy's own report is asked with its own scope; the server checks that it belongs to who is asking.
  const mine: View = { role: 'pharmacy', id }
  const q = useOverview(mine)
  const losses = useLosses(mine)
  const complaints = useComplaints(mine)
  const tasks = useTasks(mine)
  const show = useShow()
  if (q.isPending) return <><h1>Аптека № {id}</h1><Skeleton rows={8} /></>
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const p = q.data.pharmacies[0]
  if (!p) return <><h1>Аптека № {id}</h1><p>Продаж этой аптеки в Стандарт-Н ещё нет.</p></>
  const open = complaints.data?.filter((c) => c.signal.status !== 'resolved') ?? []
  const live = tasks.data?.filter((t) => !t.cancelled && t.accepted < t.total) ?? []
  const gaps = losses.data ? [...losses.data.stopped.map((g) => ({ g, why: g.empty ? 'полка пустая' : 'лежит, но не продаётся' })), ...losses.data.missing.map((g) => ({ g, why: 'не продавали месяц, хотя есть у большинства' }))] : []
  return (
    <>
      {view.role !== 'pharmacy' && <Go to="network?by=pharmacy" className="link back">Все аптеки</Go>}
      <Title help="network" action={<Go to={`tasks/new?pharmacy=${p.profileId}`} className="btn main">Дать задание</Go>}>Аптека № {p.profileId}</Title>
      <p className="muted lead">
        {placeOf(p)}. {p.manager ? `МАС ${p.manager}` : 'МАС не указан'}{p.division ? `, дивизион ${p.division}` : ''}
      </p>
      <section className="panel week" aria-label="Неделя в цифрах">
        <div className="big">
          <span className="muted">Продажи, {period(q.data.from, q.data.to)}</span>
          <b className="num">{money(p.figures.amount)}</b>
          <span><Change value={change(p.figures.amount, p.figures.amountBefore)} /> к прошлой неделе</span>
        </div>
        <ul className="facts">
          <li><span><span>Теряем на товарах</span><b className={p.lost ? 'bad' : ''}>{money(p.lost)}</b><small>в неделю, перестали продаваться {p.stopped}</small></span></li>
          <li><span><span>Рейтинг 2ГИС</span><b>{stars(p.rating?.rating)}</b><small>{p.rating ? <a href={`https://2gis.kz/firm/${p.rating.firmId}/tab/reviews`} target="_blank" rel="noreferrer">{p.rating.reviewsMonth ? `плохих ${p.rating.negativeMonth} из ${p.rating.reviewsMonth} за месяц` : 'за месяц отзывов нет'}</a> : 'карточки в 2ГИС не нашли'}</small></span></li>
          <li><span><span>Средний чек</span><b>{p.figures.receipts ? money(Math.round(p.figures.amount / p.figures.receipts)) : '—'}</b><small>чеков <Change value={change(p.figures.receipts, p.figures.receiptsBefore)} quiet /></small></span></li>
          <li><span><span>Обучение</span><b>{percent(share(p.coursePassed, p.coursePeople))}</b><small>пройдено {p.coursePassed} из {p.coursePeople}</small></span></li>
        </ul>
      </section>
      {show.on && <ul className={DEMO ? 'tiles four' : 'tiles'}>{<ExampleTiles list={q.data.pharmacies} view={mine} from="pharmacy" />}</ul>}
      <h2>Фармацевты</h2>
      <People view={mine} word="" one />
      <div className="halves"><section>
      <h2>Товары, на которых теряем</h2>
      {losses.isPending ? <Skeleton rows={4} /> : gaps.length ? (
        <ul className="panel list links">{gaps.slice(0, 20).map(({ g, why }) => <li key={g.productId}><Go to={`products/${g.productId}`}><span><b>{g.name}</b><small>{why}</small></span><b className="num bad">{money(g.lost)} в неделю</b></Go></li>)}</ul>
      ) : <p className="panel muted">Весь основной ассортимент продаётся.</p>}
      </section><section>
      <h2>Задания</h2>
      {live.length ? <ul className="panel list">{live.map((t) => <TaskLine key={t.id} t={t} />)}</ul> : <p className="panel muted">Открытых заданий нет.</p>}
      <h2>Жалобы</h2>
      {open.length ? <ul className="panel list">{open.map((c) => <ComplaintLine key={c.signal.id} c={c} />)}</ul> : <p className="panel muted">Открытых жалоб нет.</p>}
      </section></div>
    </>
  )
}
