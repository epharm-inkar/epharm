// The first page on one screen: how the week went, a tile for each subject with what is wrong there, the people below.

import { useComplaints, useLosses, useOverview, useShow, useTasks, type Overview, type View } from '../api'
import { DEMO } from '../demo/on'
import { change, count, day, money, percent, period, plural, share, signed, stars, weekday } from '../format'
import { total } from '../groups'
import { Columns, Example, Tile, Title } from '../parts'
import { Team } from '../team'
import { Change, Failed, Skeleton } from '../ui'
import { ExampleTiles, useReviewsWaiting } from './AllInOne'

/** The course the management follows now; the others are in «Обучение». */
const MAIN_COURSE = /петровакс/i
const FELL = -20
const LONG_H = 48

export function Today({ view }: { view: View }) {
  const q = useOverview(view)
  const show = useShow()
  if (q.isPending) return <><Title help="today">Сегодня</Title><p className="muted lead">Считаем неделю. После ночной загрузки продаж первый раз это занимает до минуты.</p><Skeleton rows={8} /></>
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const d = q.data
  const more = d.totals.amount - d.totals.amountBefore
  return (
    <>
      <Title help="today">{d.scope.title}</Title>
      <p className="muted lead">
        {d.scope.pharmacies} {plural(d.scope.pharmacies, 'аптека', 'аптеки', 'аптек')}. Неделя {period(d.from, d.to)}, сравнение с {period(d.previousFrom, d.previousTo)}
      </p>
      <section className="panel week" aria-label="Продажи за неделю">
        <div className="big">
          <span className="muted">Продажи за неделю</span>
          <b className="num">{money(d.totals.amount)}</b>
          <span><Change value={change(d.totals.amount, d.totals.amountBefore)} />, это на {money(Math.abs(more))} {more >= 0 ? 'больше' : 'меньше'} прошлой</span>
        </div>
        <Bars d={d} />
      </section>
      <ul className={DEMO ? 'tiles ten' : show.on ? 'tiles nine' : 'tiles'} aria-label="Что требует внимания">
        <Complaints view={view} example={show.on} />
        <Reviews d={d} view={view} example={show.on} />
        <Goods d={d} view={view} />
        <Falls d={d} />
        <MainCourse d={d} />
        <TasksTile view={view} example={show.on} />
        {show.on && <ExampleTiles list={d.pharmacies} view={view} />}
      </ul>
      {d.scope.role !== 'pharmacy' && <Team d={d} view={view} />}
    </>
  )
}

function Complaints({ view, example }: { view: View; example: boolean }) {
  const list = useComplaints(view).data
  const open = list?.filter((c) => c.signal.status !== 'resolved') ?? []
  const urgent = open.filter((c) => c.urgent).length
  const fresh = open.filter((c) => c.signal.status === 'new').length
  const long = open.filter((c) => c.hours >= LONG_H).length
  return (
    <Tile to="voice" title={example ? <>Жалобы <Example /></> : 'Жалобы'} value={list ? open.length : '…'} unit={plural(open.length, 'открыта', 'открыты', 'открыто')} bad={urgent + long > 0}>
      {urgent > 0 && <em className="bad">срочных {urgent}</em>}
      {fresh > 0 && <em>никто не взял {fresh}</em>}
      {long > 0 && <em className="bad">дольше двух дней {long}</em>}
      {list && !open.length && <em>все закрыты</em>}
    </Tile>
  )
}

function Reviews({ d, view, example }: { d: Overview; view: View; example: boolean }) {
  const all = total(d.pharmacies)
  const waiting = useReviewsWaiting(view)
  return (
    <Tile to={waiting ? 'voice?tab=reviews' : 'voice?tab=rating'} title="Отзывы 2ГИС" value={stars(all.rating)} unit="рейтинг">
      <em>плохих {all.negative} из {all.reviews} за месяц</em>
      {waiting > 0 && <em className="bad">без ответа {waiting}{example && !DEMO ? ' (пример)' : ''}</em>}
    </Tile>
  )
}

function Goods({ d, view }: { d: Overview; view: View }) {
  const worst = useLosses(view).data?.stopped[0]
  return (
    <Tile to="products" title="Теряем на товарах" value={money(d.lost)} unit="в неделю" bad={d.lost > 0}>
      <em>{d.stoppedProducts ? `перестали продаваться ${d.stoppedProducts}` : 'всё основное продаётся'}</em>
      {worst && <em>больше всего {worst.name}</em>}
    </Tile>
  )
}

function Falls({ d }: { d: Overview }) {
  const fell = d.pharmacies.map((p) => ({ p, by: change(p.figures.amount, p.figures.amountBefore) })).filter((x) => x.by !== null && x.by <= FELL).sort((a, b) => (a.by ?? 0) - (b.by ?? 0))
  const worst = fell[0]
  return (
    <Tile to="network?by=pharmacy&sort=change.asc" title="Продажи упали" value={fell.length} unit={plural(fell.length, 'аптека', 'аптеки', 'аптек')} bad={fell.length > 0}>
      <em>на 20% и больше за неделю</em>
      {worst && <em>сильнее всех № {worst.p.profileId}: {signed(worst.by)}</em>}
    </Tile>
  )
}

function MainCourse({ d }: { d: Overview }) {
  const course = d.courses.find((c) => MAIN_COURSE.test(c.name)) ?? d.courses[0]
  if (!course) return <Tile to="learning" title="Обучение" value="—"><em>курсов не назначено</em></Tile>
  const left = course.people - course.passed
  return (
    <Tile to={`learning/${course.id}`} title={MAIN_COURSE.test(course.name) ? 'Курс «Петровакс»' : 'Обучение'} value={percent(share(course.passed, course.people))} unit="прошли">
      <em>{left ? `не прошли ${count(left)} из ${count(course.people)}` : 'прошли все'}</em>
    </Tile>
  )
}

function TasksTile({ view, example }: { view: View; example: boolean }) {
  const list = useTasks(view).data
  const live = list?.filter((t) => !t.cancelled && t.accepted < t.total) ?? []
  const late = live.filter((t) => t.late).length
  const check = live.reduce((a, t) => a + t.waiting, 0)
  return (
    <Tile to={late ? 'tasks?show=late' : 'tasks'} title={example ? <>Задания <Example /></> : 'Задания'} value={list ? live.length : '…'} unit={plural(live.length, 'идёт', 'идут', 'идут')} bad={late > 0}>
      {late > 0 && <em className="bad">просрочено {late}</em>}
      {check > 0 && <em>отчётов на проверке: {check}</em>}
      {list && !live.length && <em>открытых нет</em>}
    </Tile>
  )
}

function Bars({ d }: { d: Overview }) {
  return (
    <Columns note="Столбик: эта неделя, чёрточка: прошлая. Наведите на день" cols={d.daily.map((x) => ({
      key: x.day, label: weekday(x.day), value: x.amount, before: x.amountBefore, tip: `${day(x.day)}: ${money(x.amount)}, неделей раньше ${money(x.amountBefore)}`,
    }))} />
  )
}
