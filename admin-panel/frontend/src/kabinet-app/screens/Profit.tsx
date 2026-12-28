// «Прибыльность»: what is left of the sales after goods, rent and wages, by people and by pharmacy.

import { useMemo } from 'react'
import { ChartNoAxesColumn, Table2 } from 'lucide-react'
import { useOverview, type View } from '../api'
import { earnedIn, profitByMonth, sumOf, type Earned } from '../example/profit'
import { change, money, percent, plural, stars } from '../format'
import { groupBy, LEVEL_TITLE, levelsOf, type Group } from '../levels'
import { useParam, useSort } from '../nav'
import { Columns, Compare, DataTable, Looks, Title, type Column } from '../parts'
import { Change, Empty, Failed, Skeleton, Tabs } from '../ui'

const LOOKS = ['table', 'compare'] as const
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const rate = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null)
const pct = (v: number | null) => (v === null ? '—' : `${v < 0 ? '−' : ''}${stars(Math.abs(v))}%`)

export function Profit({ view }: { view: View }) {
  const q = useOverview(view)
  const levels = levelsOf(view)
  const [by, setBy] = useParam('by', levels, levels[0])
  const [look, setLook] = useParam('look', LOOKS, 'table')
  const [sort, setSort] = useSort()
  const list = useMemo(() => earnedIn(q.data?.pharmacies ?? []), [q.data])
  const title = <Title help="profit" example>Прибыльность</Title>
  if (q.isPending) return <>{title}<Skeleton rows={8} /></>
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  if (!list.length) return <>{title}<div className="panel"><Empty title="Продаж за месяц нет" /></div></>
  const s = (key: Parameters<typeof sumOf>[1]) => sumOf(list, key)
  const profit = s('profit')
  const red = list.filter((p) => p.profit < 0)
  const month = new Date().getMonth()
  const months = profitByMonth(list)
  const spent = [{ id: 'goods', title: 'Закупка товара', value: s('sales') - s('margin'), tone: '#a9bdb5' }, { id: 'rent', title: 'Аренда', value: s('rent'), tone: '#d9a441' }, { id: 'wages', title: 'Зарплата', value: s('wages'), tone: '#3d7ea6' }, { id: 'other', title: 'Прочее', value: s('other'), tone: '#7c9096' }, { id: 'profit', title: 'Прибыль', value: Math.max(0, profit), tone: 'var(--main)' }]
  const rows = groupBy(list, by).sort((a, b) => sumOf(b.list, 'profit') - sumOf(a.list, 'profit'))
  const of = (g: Group<Earned>, key: Parameters<typeof sumOf>[1]) => sumOf(g.list, key)
  const columns: Column<Group<Earned>>[] = [
    { id: 'profit', title: 'Прибыль', value: (g) => of(g, 'profit'), show: (g) => <b className={of(g, 'profit') < 0 ? 'bad' : 'good'}>{money(of(g, 'profit'))}</b> },
    { id: 'rate', title: 'От продаж', value: (g) => rate(of(g, 'profit'), of(g, 'sales')), show: (g) => pct(rate(of(g, 'profit'), of(g, 'sales'))) },
    { id: 'change', title: 'К\u00a0прошлому', value: (g) => change(of(g, 'profit'), of(g, 'profitBefore')), show: (g) => <Change value={change(of(g, 'profit'), of(g, 'profitBefore'))} /> },
    { id: 'sales', title: 'Продажи', value: (g) => of(g, 'sales'), show: (g) => money(of(g, 'sales')) },
    { id: 'margin', title: 'Наценка', value: (g) => of(g, 'margin'), show: (g) => money(of(g, 'margin')) },
    { id: 'costs', title: 'Аренда и зарплата', label: 'Расходы', value: (g) => of(g, 'rent') + of(g, 'wages'), show: (g) => money(of(g, 'rent') + of(g, 'wages')) },
    ...(by === 'pharmacy' ? [] : [{ id: 'red', title: 'В минусе', value: (g: Group<Earned>) => g.list.filter((p) => p.profit < 0).length, show: (g: Group<Earned>) => { const n = g.list.filter((p) => p.profit < 0).length; return <span className={n ? 'bad' : ''}>{n} апт.</span> } }]),
  ]
  return (
    <>
      {title}
      <p className="muted lead">Что остаётся после закупки, аренды и зарплаты. За последние 30 дней</p>
      <section className="panel week" aria-label="Месяц в цифрах">
        <div className="big">
          <span className="muted">Прибыль за месяц</span>
          <b className={`num ${profit < 0 ? 'bad' : ''}`}>{money(profit)}</b>
          <span>{pct(rate(profit, s('sales')))} от продаж, <Change value={change(profit, s('profitBefore'))} /> к прошлому месяцу</span>
        </div>
        <Columns tall note="Прибыль по месяцам, наведите на столбик" cols={months.map((v, i) => { const name = MONTHS[(month - 5 + i + 12) % 12]; return { key: name, label: name, value: v, tip: `${name}: ${money(v)}` } })} />
        <ul className="facts">
          <li><span><span>Продажи</span><b>{money(s('sales'))}</b><small>за 30 дней</small></span></li>
          <li><span><span>Наценка</span><b>{pct(rate(s('margin'), s('sales')))}</b><small>{money(s('margin'))}</small></span></li>
          <li><span><span>Аренда и зарплата</span><b>{money(s('rent') + s('wages'))}</b><small>{pct(rate(s('rent') + s('wages'), s('sales')))} от продаж</small></span></li>
          <li><span><span>Аптек в минусе</span><b className={red.length ? 'bad' : ''}>{red.length}</b><small>{red.length ? `теряют ${money(Math.abs(sumOf(red, 'profit')))} в месяц` : 'все зарабатывают'}</small></span></li>
        </ul>
      </section>
      <section className="panel" aria-label="Куда уходят деньги">
        <h3>Куда уходит каждая тысяча продаж</h3>
        <div className="split where" aria-hidden="true">{spent.map((x) => <i key={x.id} style={{ flexGrow: x.value, background: x.tone }} />)}</div>
        <ul className="keys">{spent.map((x) => <li key={x.id}><i className="dot-key" style={{ background: x.tone }} /><span>{x.title}<b className="num">{Math.round((x.value / s('sales')) * 1000)} ₸</b></span></li>)}</ul>
      </section>
      <div className="tools">
        {levels.length > 1 && <Tabs label="По кому" value={by} pick={setBy} options={levels.map((l) => ({ id: l, title: LEVEL_TITLE[l] }))} />}
        <Looks value={look} pick={setLook} options={[{ id: 'table', title: 'Таблица', icon: Table2 }, { id: 'compare', title: 'Сравнение', icon: ChartNoAxesColumn }]} />
      </div>
      <div className="panel">
        {look === 'compare' ? <Compare bars={rows.map((g) => ({ id: g.id, title: g.title, sub: g.sub, value: of(g, 'profit'), text: money(of(g, 'profit')) }))} /> : (
          <DataTable rows={rows} columns={columns} keyOf={(g) => g.id} to={(g) => (by === 'pharmacy' ? g.to : `profit${g.to}`)} sort={sort} setSort={setSort}
            name={{ title: by === 'pharmacy' ? 'Аптека' : 'Кто', value: (g) => g.title, show: (g) => <><b>{g.title}</b><small>{by === 'pharmacy' ? g.sub : `${g.sub}, ${g.list.length} ${plural(g.list.length, 'аптека', 'аптеки', 'аптек')}`}</small></> }} />
        )}
      </div>
      <p className="muted note">{percent(Math.round((red.length / list.length) * 100))} аптек работают в минус: обычно это маленькие продажи при той же аренде.</p>
    </>
  )
}
