// «Спасённые продажи»: the product was not there, the customer still bought it from the network.

import { useMemo } from 'react'
import { ChartNoAxesColumn, List, Table2 } from 'lucide-react'
import { usePeople, useRescues, type Place, type Rescue, type View } from '../api'
import { addDays, count, day, money, period, plural, today, when } from '../format'
import { groupBy, LEVEL_TITLE, levelsOf, type Group, type Level } from '../levels'
import { exampleOrders } from '../example'
import { useParam, useSort } from '../nav'
import { Columns, Compare, DataTable, Looks, Title, type Column } from '../parts'
import { Empty, Failed, Skeleton, Tabs } from '../ui'

const DAYS = ['28', '7', '90'] as const
const LOOKS = ['table', 'compare', 'orders'] as const
const paid = (o: Rescue) => o.status === 'paid' || o.status === 'done'
const sum = (list: Rescue[]) => list.filter(paid).reduce((a, o) => a + o.amount, 0)
type Order = Rescue & Place

const inside = (view: View) => (p: Place) =>
  view.role === 'division' ? String(p.division) === view.id : view.role === 'manager' ? p.manager === view.id : view.role === 'pharmacy' ? String(p.profileId) === view.id : true

export function Saved({ view }: { view: View }) {
  const [days, setDays] = useParam('days', DAYS, '28')
  const [example, setExample] = useParam('example', ['no', 'yes'] as const, 'no')
  const q = useRescues(view, Number(days))
  const people = usePeople()
  const fake = example === 'yes' && !q.data?.connected
  const orders = useMemo<Order[]>(() => {
    const places = (people.data?.pharmacies ?? []).filter(inside(view))
    const by = new Map(places.map((p) => [p.profileId, p]))
    const list = fake ? exampleOrders(places.filter((p) => p.manager), Number(days)) : (q.data?.items ?? [])
    return list.flatMap((o) => {
      const p = by.get(o.profileId)
      return p ? [{ ...p, ...o }] : []
    })
  }, [people.data, q.data, view, fake, days])
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  return (
    <>
      <Title help="saved">Спасённые продажи</Title>
      <p className="muted lead">Товара не было на полке, но покупатель купил у нас: фармацевт заказал его из соседней аптеки</p>
      {q.isPending || people.isPending ? <Skeleton /> : !q.data.connected && !fake ? (
        <section className="panel soon">
          <Empty title="Заказов пока нет: кнопка на кассе ещё не включена">
            <p>Когда фармацевты начнут оформлять заказы из соседних аптек, здесь появится, сколько покупателей и денег они удержали: по дивизионерам, МАС, аптекам и каждому фармацевту.</p>
            <button className="btn main" onClick={() => setExample('yes')}>Показать на примере</button>
          </Empty>
        </section>
      ) : (
        <>
          {fake && <p className="example"><b>Это пример, цифры придуманы.</b> Кнопка на кассах ещё не включена. <button className="link" onClick={() => setExample('no')}>Убрать пример</button></p>}
          <Orders orders={orders} view={view} days={days} setDays={setDays} />
        </>
      )}
    </>
  )
}

function Orders({ orders, view, days, setDays }: { orders: Order[]; view: View; days: (typeof DAYS)[number]; setDays: (d: (typeof DAYS)[number]) => void }) {
  const levels: (Level | 'person')[] = [...levelsOf(view), 'person']
  const [by, setBy] = useParam('by', levels, levels[0])
  const [look, setLook] = useParam('look', LOOKS, 'table')
  const [sort, setSort] = useSort()
  const groups = useMemo<Group<Order>[]>(() => {
    if (by !== 'person') return groupBy(orders, by).sort((a, b) => sum(b.list) - sum(a.list))
    const people = new Map<string, Order[]>()
    for (const o of orders) people.set(o.pharmacistId || o.pharmacist, [...(people.get(o.pharmacistId || o.pharmacist) ?? []), o])
    return [...people].map(([id, list]) => ({ id, title: list[0].pharmacist || 'Имя не указано', sub: `№ ${list[0].profileId}, ${list[0].city}`, to: `pharmacy/${list[0].profileId}`, list })).sort((a, b) => sum(b.list) - sum(a.list))
  }, [orders, by])
  const ok = orders.filter(paid)
  const total = sum(orders)
  const courier = ok.filter((o) => o.way === 'courier').length
  const span = days === '7' ? 7 : 28
  const now = today()
  const daily = Array.from({ length: span }, (_, i) => addDays(now, i - span + 1)).map((iso) => {
    const list = ok.filter((o) => today(new Date(o.createdAt)) === iso)
    return { key: iso, label: String(Number(iso.slice(8))), value: sum(list), tip: `${day(iso)}: ${list.length ? `${list.length} на ${money(sum(list))}` : 'не было'}` }
  })
  const columns: Column<Group<Order>>[] = [
    { id: 'sum', title: 'Спасли', value: (g) => sum(g.list), show: (g) => <b className="good">{money(sum(g.list))}</b> },
    { id: 'n', title: 'Покупателей', value: (g) => g.list.filter(paid).length, show: (g) => g.list.filter(paid).length },
    { id: 'mean', title: 'Средний заказ', value: (g) => sum(g.list) / Math.max(1, g.list.filter(paid).length), show: (g) => money(Math.round(sum(g.list) / Math.max(1, g.list.filter(paid).length))) },
    { id: 'courier', title: 'Курьером', value: (g) => g.list.filter((o) => paid(o) && o.way === 'courier').length, show: (g) => g.list.filter((o) => paid(o) && o.way === 'courier').length },
    { id: 'left', title: 'Не оплатили', value: (g) => g.list.filter((o) => !paid(o)).length, show: (g) => g.list.filter((o) => !paid(o)).length },
  ]
  const orderColumns: Column<Order>[] = [
    { id: 'amount', title: 'Сумма', value: (o) => o.amount, show: (o) => money(o.amount) },
    { id: 'person', title: 'Кто оформил', left: true, first: 'asc', value: (o) => o.pharmacist, show: (o) => <>{o.pharmacist}, № {o.profileId}</> },
    { id: 'from', title: 'Откуда товар', left: true, value: (o) => o.fromPlace, show: (o) => o.fromPlace || '—' },
    { id: 'way', title: 'Как получит', left: true, value: (o) => o.way, show: (o) => (o.way === 'courier' ? 'курьер' : 'самовывоз') },
    { id: 'status', title: 'Состояние', left: true, value: (o) => o.status, show: (o) => ({ waiting: 'ждёт оплаты', paid: 'оплачен', done: 'получен', cancelled: 'отменён' })[o.status] },
  ]
  return (
    <>
      <Tabs label="За сколько дней" value={days} pick={setDays} options={[{ id: '7', title: '7 дней' }, { id: '28', title: '28 дней' }, { id: '90', title: '90 дней' }]} />
      <section className="panel week" aria-label="Итог">
        <div className="big">
          <span className="muted">{period(addDays(now, 1 - Number(days)), now)}</span>
          <b className="num good">{money(total)}</b>
          <span>{count(ok.length)} {plural(ok.length, 'покупатель не ушёл', 'покупателя не ушли', 'покупателей не ушли')} к конкурентам</span>
        </div>
        <Columns tall note={days === '90' ? 'По дням за последние 28 дней, наведите на столбик' : 'По дням, наведите на столбик'} cols={daily} />
        <ul className="facts">
          <li><span><span>Курьером</span><b>{courier}</b><small>привезли домой</small></span></li>
          <li><span><span>Самовывозом</span><b>{ok.length - courier}</b><small>забрали в соседней аптеке</small></span></li>
          <li><span><span>Средний заказ</span><b>{ok.length ? money(Math.round(total / ok.length)) : '—'}</b><small>на покупателя</small></span></li>
          <li><span><span>Не оплатили</span><b>{orders.length - ok.length}</b><small>ждут или отменены</small></span></li>
        </ul>
      </section>
      <div className="tools">
        {look !== 'orders' && <Tabs label="По кому" value={by} pick={setBy} options={levels.map((l) => ({ id: l, title: l === 'person' ? 'Фармацевты' : LEVEL_TITLE[l] }))} />}
        <Looks value={look} pick={setLook} options={[{ id: 'table', title: 'Таблица', icon: Table2 }, { id: 'compare', title: 'Сравнение', icon: ChartNoAxesColumn }, { id: 'orders', title: 'Заказы', icon: List }]} />
      </div>
      <div className="panel">
        {look === 'orders' ? (
          <DataTable rows={orders} columns={orderColumns} keyOf={(o) => o.id} sort={sort} setSort={setSort} empty="Заказов не было" name={{ title: 'Товар', value: (o) => o.product, show: (o) => <><b>{o.product || 'Товар не указан'}</b><small>{when(o.createdAt)}</small></> }} />
        ) : look === 'compare' ? (
          <Compare bars={groups.map((g) => ({ id: g.id, title: g.title, sub: g.sub, value: sum(g.list), text: money(sum(g.list)) }))} />
        ) : (
          <DataTable
            rows={groups} columns={columns} keyOf={(g) => g.id} to={(g) => (by === 'pharmacy' || by === 'person' ? g.to : `saved${g.to}`)} sort={sort} setSort={setSort} empty="Заказов не было"
            name={{ title: 'Кто', value: (g) => g.title, show: (g) => <><b>{g.title}</b><small>{g.sub}</small></> }}
          />
        )}
      </div>
    </>
  )
}
