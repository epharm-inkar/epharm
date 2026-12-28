// Division heads, managers, pharmacies and pharmacists: the same figures as a table, as bars to compare, or as a tree.

import { useMemo, useState } from 'react'
import { ChartNoAxesColumn, ChevronRight, ListTree, Table2 } from 'lucide-react'
import { DEMO } from './demo/on'
import { usePharmacists, type Overview, type Pharmacist, type Pharmacy, type View } from './api'
import { change, count, glue, money, percent, plural, share, stars } from './format'
import { placeOf, rowsOf, total, type Row } from './groups'
import { LEVEL_TITLE, levelsOf, type Level } from './levels'
import { Go, useParam, useSort, useWord, viewKey } from './nav'
import { Compare, DataTable, Looks, Meter, type Column } from './parts'
import { Change, Empty, Failed, Skeleton, Tabs } from './ui'

const LOOKS = ['table', 'compare', 'tree'] as const
type Who = Level | 'person'

const hrefOf = (r: Row) => (r.view.role === 'pharmacy' ? `pharmacy/${r.id}` : `?as=${encodeURIComponent(viewKey(r.view))}`)
const Course = ({ passed, people }: { passed: number; people: number }) =>
  people ? <span className="with-meter">{percent(share(passed, people))}<Meter part={passed} whole={people} /></span> : <>—</>

const columns = (all: Row): Column<Row>[] => [
  { id: 'amount', title: 'Продажи', value: (r) => r.amount, show: (r) => money(r.amount), foot: money(all.amount) },
  { id: 'change', title: 'К\u00a0прошлой', value: (r) => r.change, show: (r) => <Change value={r.change} />, foot: <Change value={all.change} /> },
  { id: 'lost', title: 'Теряем в неделю', label: 'Теряем', value: (r) => r.lost, show: (r) => (r.lost ? money(r.lost) : '0'), none: (r) => !r.lost, foot: money(all.lost) },
  { id: 'rating', title: 'Рейтинг 2ГИС', label: 'Рейтинг', first: 'asc', value: (r) => r.rating, show: (r) => <span className={r.rating !== null && r.rating < 3.5 ? 'bad' : ''}>{stars(r.rating)}</span>, foot: stars(all.rating) },
  { id: 'negative', title: 'Плохих отзывов', label: 'Плохих', value: (r) => r.negative, show: (r) => (r.reviews ? `${r.negative} из ${r.reviews}` : '0'), none: (r) => !r.reviews, foot: `${all.negative} из ${all.reviews}` },
  { id: 'course', title: 'Обучение', first: 'asc', value: (r) => r.course, show: (r) => <Course passed={r.coursePassed} people={r.coursePeople} />, foot: percent(all.course) },
  { id: 'complaints', title: 'Жалобы', value: (r) => r.complaints, show: (r) => <span className={r.complaints ? 'bad' : ''}>{r.complaints}</span>, none: (r) => !r.complaints, foot: count(all.complaints) },
  { id: 'tasks', title: 'Не сдали задания', label: 'Не сдали', value: (r) => r.late * 1000 + r.tasks, show: (r) => <>{r.tasks}{r.late ? <span className="bad">, {r.late} проср.</span> : ''}</>, none: (r) => !r.tasks, foot: count(all.tasks) },
]

const METRICS = [
  { id: 'amount', title: 'Продажи', bad: false },
  { id: 'change', title: 'К прошлой неделе', bad: false },
  { id: 'lost', title: 'Теряем', bad: true },
  { id: 'rating', title: 'Рейтинг', bad: false },
  { id: 'negative', title: 'Плохие отзывы', bad: true },
  { id: 'course', title: 'Обучение', bad: false },
] as const
type Metric = (typeof METRICS)[number]['id']
const shown = (r: Row, m: Metric) =>
  m === 'amount' ? money(r.amount) : m === 'change' ? signedText(r) : m === 'lost' ? money(r.lost) : m === 'rating' ? stars(r.rating) : m === 'negative' ? `${r.negative} из ${r.reviews}` : percent(r.course)
const signedText = (r: Row) => (r.change === null ? '—' : `${r.change > 0 ? '+' : r.change < 0 ? '−' : ''}${Math.abs(r.change).toFixed(1).replace('.', ',')}%`)

/** `full` is the page of its own: with pharmacies, pharmacists and a search; the first page shows the people right below. */
export function Team({ d, view, full }: { d: Overview; view: View; full?: boolean }) {
  const levels = levelsOf(view)
  const options: Who[] = full ? [...levels, 'person'] : [levels[0]]
  const [by, setBy] = useParam<Who>('by', options, options[0])
  const [look, setLook] = useParam('look', LOOKS, 'table')
  const [metric, setMetric] = useParam<Metric>('metric', METRICS.map((m) => m.id), 'amount')
  const [sort, setSort] = useSort()
  const [word, setWord] = useWord('q')
  const all = useMemo(() => total(d.pharmacies), [d.pharmacies])
  const rows = useMemo(() => {
    if (by === 'person') return []
    const need = word.trim().toLowerCase()
    return rowsOf(d.pharmacies, by).filter((r) => !need || `${r.title} ${r.sub}`.toLowerCase().includes(need))
  }, [d.pharmacies, by, word])
  const views = [
    { id: 'table' as const, title: 'Таблица', icon: Table2 },
    ...(by === 'person' ? [] : [{ id: 'compare' as const, title: 'Сравнение', icon: ChartNoAxesColumn }]),
    ...(by === 'person' || view.role === 'manager' || view.role === 'pharmacy' ? [] : [{ id: 'tree' as const, title: 'Дерево', icon: ListTree }]),
  ]
  const now = views.some((v) => v.id === look) ? look : 'table'
  return (
    <section className="team">
      <div className="tools">
        {full && now !== 'tree' && <Tabs label="Кого показать" value={by} pick={setBy} options={options.map((id) => ({ id, title: id === 'person' ? 'Фармацевты' : LEVEL_TITLE[id] }))} />}
        {!full && <h2>{LEVEL_TITLE[levels[0]]}</h2>}
        {views.length > 1 && <Looks value={now} pick={setLook} options={views} />}
      </div>
      {full && now !== 'tree' && <input className="field find" type="search" placeholder={by === 'pharmacy' ? 'Номер, город или улица' : 'Фамилия'} value={word} onChange={(e) => setWord(e.target.value)} aria-label="Найти в списке" />}
      {by === 'person' ? <People view={view} word={word} /> : now === 'table' ? (
        <div className="panel"><DataTable
          rows={rows} columns={columns(all)} keyOf={(r) => r.id} to={hrefOf} sort={sort} setSort={setSort} total={word ? undefined : 'Всего'}
          name={{ title: by === 'pharmacy' ? 'Аптека' : 'Кто', value: (r) => (by === 'division' ? Number(r.id) : r.title), show: (r) => <><b>{glue(r.title)}</b><small>{r.sub}</small></> }}
        /></div>
      ) : now === 'compare' ? <Bars rows={rows} all={all} metric={metric} setMetric={setMetric} /> : <Tree list={d.pharmacies} view={view} />}
    </section>
  )
}

function Bars({ rows, all, metric, setMetric }: { rows: Row[]; all: Row; metric: Metric; setMetric: (m: Metric) => void }) {
  const m = METRICS.find((x) => x.id === metric) ?? METRICS[0]
  const value = (r: Row) => (metric === 'negative' ? r.negative : r[metric])
  const list = rows.filter((r) => value(r) !== null).sort((a, b) => (value(b) ?? 0) - (value(a) ?? 0))
  const mean = metric === 'rating' ? all.rating : metric === 'course' ? all.course : metric === 'change' ? all.change : null
  return (
    <div className="panel">
      <Tabs label="Что сравнить" value={metric} pick={setMetric} options={METRICS.map((x) => ({ id: x.id, title: x.title }))} />
      <Compare
        bad={m.bad} average={mean === null ? undefined : { value: mean, text: `В среднем ${shown(all, metric)}` }}
        bars={list.map((r) => ({ id: r.id, title: r.title, sub: r.sub, value: value(r), text: shown(r, metric), to: hrefOf(r) }))}
      />
    </div>
  )
}

// ── The tree ──

function Tree({ list, view }: { list: Pharmacy[]; view: View }) {
  const people = usePharmacists(view)
  const staff = useMemo(() => {
    const by = new Map<number, Pharmacist[]>()
    for (const p of people.data?.people ?? []) by.set(p.profileId, [...(by.get(p.profileId) ?? []), p])
    return by
  }, [people.data])
  const first = view.role === 'director' ? 'division' : 'manager'
  return (
    <div className="panel tree">
      <p className="tree-head" aria-hidden="true"><span>Нажмите на строку, чтобы раскрыть</span><span>Продажи</span><span>К прошлой</span><span>Теряем</span><span>Обучение</span></p>
      {rowsOf(list, first).map((r) => <Branch key={r.id} row={r} level={first} list={list.filter((p) => (first === 'division' ? String(p.division) : p.manager) === r.id)} staff={staff} depth={0} />)}
    </div>
  )
}

function Branch({ row, level, list, staff, depth }: { row: Row; level: Level; list: Pharmacy[]; staff: Map<number, Pharmacist[]>; depth: number }) {
  const [open, setOpen] = useState(false)
  const next: Level = level === 'division' ? 'manager' : 'pharmacy'
  const mine = level === 'pharmacy' ? (staff.get(Number(row.id)) ?? []) : []
  return (
    <div className={`branch d${depth}`}>
      <div className="twig">
        <button aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronRight size={18} aria-hidden="true" /><span><b>{row.title}</b><small>{row.sub}</small></span>
        </button>
        <span className="num">{money(row.amount)}</span>
        <Change value={row.change} />
        <span className="num">{money(row.lost)}</span>
        <span className="num">{percent(row.course)}</span>
      </div>
      {open && (
        <div className="leaves">
          {level === 'pharmacy' ? (
            <>
              {mine.map((p) => (
                <div className="twig leaf" key={p.id}>
                  <span><b>{p.name}</b><small>{p.receipts ? `${count(p.receipts)} ${plural(p.receipts, 'чек', 'чека', 'чеков')}` : 'чеков за неделю нет'}</small></span>
                  <span className="num">{money(p.amount)}</span><Change value={change(p.amount, p.amountBefore)} /><span>—</span><span className="num">{p.coursesPassed} из {p.courses}</span>
                </div>
              ))}
              {!mine.length && <p className="muted">Фармацевтов с карточкой ePharm в этой аптеке нет.</p>}
              <Go to={`pharmacy/${row.id}`} className="link">Страница аптеки</Go>
            </>
          ) : rowsOf(list, next).map((r) => <Branch key={r.id} row={r} level={next} list={next === 'manager' ? list.filter((p) => p.manager === r.id) : []} staff={staff} depth={depth + 1} />)}
        </div>
      )}
    </div>
  )
}

// ── Pharmacists ──

/** `one`: the list of a single pharmacy, whose address is already in the title of the page. */
export function People({ view, word, one }: { view: View; word: string; one?: boolean }) {
  const q = usePharmacists(view)
  const [sort, setSort] = useSort()
  if (q.isPending) return <Skeleton rows={8} />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const need = word.trim().toLowerCase()
  const rows = q.data.people.filter((p) => !need || `${p.name} № ${p.profileId} ${placeOf(p)} ${p.manager}`.toLowerCase().includes(need))
  if (!q.data.people.length) return <Empty title="Фармацевтов с карточкой ePharm здесь нет" />
  const columns: Column<Pharmacist>[] = [
    { id: 'receipts', title: 'Чеков', value: (p) => p.receipts, show: (p) => count(p.receipts), none: (p) => !p.receipts },
    { id: 'amount', title: 'Продажи', value: (p) => p.amount, show: (p) => money(p.amount), none: (p) => !p.amount },
    { id: 'change', title: 'К\u00a0прошлой', value: (p) => change(p.amount, p.amountBefore), show: (p) => <Change value={change(p.amount, p.amountBefore)} /> },
    { id: 'promo', title: 'Упаковок с бонусом', label: 'С бонусом', value: (p) => p.promoPacks, show: (p) => count(p.promoPacks), none: (p) => !p.promoPacks },
    { id: 'course', title: 'Курсы', first: 'asc', value: (p) => share(p.coursesPassed, p.courses), show: (p) => (p.courses ? <span className="with-meter">{p.coursesPassed} из {p.courses}<Meter part={p.coursesPassed} whole={p.courses} /></span> : '—') },
    { id: 'saved', title: 'Спас продаж', label: 'Спас', value: (p) => p.rescuedAmount, show: (p) => (p.rescued ? `${p.rescued} на ${money(p.rescuedAmount)}` : '0'), none: (p) => !p.rescued },
    { id: 'tasks', title: 'Личные задания', label: 'Задания', value: (p) => p.openTasks, show: (p) => <>{p.openTasks}{p.lateTasks ? <span className="bad">, {p.lateTasks} проср.</span> : ''}</>, none: (p) => !p.openTasks },
  ]
  return (
    <div className="panel">
      <DataTable
        rows={rows} columns={columns} keyOf={(p) => p.id} to={one ? undefined : (p) => `pharmacy/${p.profileId}`} sort={sort} setSort={setSort}
        name={{ title: 'Фармацевт', value: (p) => p.name, show: (p) => <><b>{p.name}</b>{!one && <small>№ {p.profileId}, {placeOf(p)}</small>}</> }}
      />
      {!DEMO && <p className="muted note">Чеки и продажи видны у тех, чья касса работает с ePharm.</p>}
    </div>
  )
}
