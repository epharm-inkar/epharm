// Products in money: what the pharmacies of the view lose, on what, where and why.

import { useMemo } from 'react'
import { ChartNoAxesColumn, Table2, Users } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { useLosses, usePeople, useProduct, useReport, type Loss, type Losses, type Product, type ProductRow, type SaleState, type View } from '../api'
import { change, count, day, glue, money, percent, period, plural, share, when } from '../format'
import { placeOf } from '../groups'
import { groupBy, LEVEL_TITLE, levelsOf } from '../levels'
import { Go, useParam, useSort, useWord } from '../nav'
import { Columns, Compare, DataTable, Looks, Meter, Title, type Column } from '../parts'
import { Change, Empty, Failed, Skeleton, Tabs } from '../ui'

const TABS = ['stopped', 'missing', 'fall', 'rise', 'promo'] as const
type Tab = (typeof TABS)[number]
const NOTE: Record<Tab, string> = {
  stopped: 'Аптека продавала товар три недели подряд, а за последнюю ни одной продажи.',
  missing: 'Товар продаёт большинство аптек сети, а в этих за четыре недели ни одной продажи.',
  fall: 'Где выручка упала сильнее всего по сравнению с прошлой неделей.',
  rise: 'Где выручка выросла сильнее всего. Проверьте, что запаса хватит.',
  promo: 'Товары, за которые фармацевту платят бонус.',
}
const LOOKS = ['table', 'compare', 'places'] as const

export function Products({ view }: { view: View }) {
  const [tab, setTab] = useParam<Tab>('tab', TABS, 'stopped')
  const q = useLosses(view)
  const d = q.data
  return (
    <>
      <Title help="products">Товары</Title>
      {q.isPending ? <Skeleton rows={9} /> : q.isError ? <Failed error={q.error} again={() => void q.refetch()} /> : d && (
        <>
          <p className="muted lead">Неделя {period(d.weekFrom, d.to)}{d.stockReadAt ? `, остатки прочитаны ${when(d.stockReadAt)}` : ''}</p>
          <Lost d={d} />
          <Tabs label="Какие товары" value={tab} pick={setTab} options={[
            { id: 'stopped', title: 'Перестали продаваться', count: d.stopped.length }, { id: 'missing', title: 'Нет в аптеках', count: d.missing.length },
            { id: 'fall', title: 'Упали' }, { id: 'rise', title: 'Выросли' }, { id: 'promo', title: 'С бонусом' },
          ]} />
          <p className="muted under-tabs">{NOTE[tab]}</p>
          {tab === 'stopped' || tab === 'missing' ? <Gaps key={tab} d={d} tab={tab} view={view} /> : <Moved key={tab} view={view} tab={tab} />}
        </>
      )}
    </>
  )
}

/** The answer first: how much is lost in a week, and which part of it is an empty shelf. */
function Lost({ d }: { d: Losses }) {
  const idle = d.stoppedLost - d.stoppedLostEmpty
  if (!d.stoppedLost) return <section className="panel loss"><h2>Потерь на товарах нет</h2><p className="muted">Всё, что аптеки продавали раньше, продавалось и на этой неделе.</p></section>
  return (
    <section className="panel loss" aria-label="Потери за неделю">
      <div className="big">
        <span className="muted">Теряем за неделю примерно</span>
        <b className="num bad">{money(d.stoppedLost)}</b>
        <span>на {count(d.stopped.length)} {plural(d.stopped.length, 'товаре', 'товарах', 'товарах')}, которые перестали продаваться</span>
      </div>
      {d.stockReadAt && (
        <div className="why">
          <span className="split" aria-hidden="true">
            {d.stoppedLostEmpty > 0 && <i className="fall" style={{ flexGrow: d.stoppedLostEmpty }} />}
            {idle > 0 && <i className="fall soft" style={{ flexGrow: idle }} />}
          </span>
          <ul>
            <li><i className="dot-key fall" aria-hidden="true" /><span><b>{money(d.stoppedLostEmpty)}</b> полка пустая<small>товар закончился, нужна поставка</small></span></li>
            <li><i className="dot-key fall soft" aria-hidden="true" /><span><b>{money(idle)}</b> товар лежит, но не продаётся<small>цена, выкладка или фармацевты о нём забыли</small></span></li>
          </ul>
        </div>
      )}
    </section>
  )
}

function Gaps({ d, tab, view }: { d: Losses; tab: 'stopped' | 'missing'; view: View }) {
  const [look, setLook] = useParam('look', LOOKS, 'table')
  const [sort, setSort] = useSort()
  const [word, setWord] = useWord('q')
  const need = word.trim().toLowerCase()
  const list = d[tab].filter((g) => !need || `${g.name} ${g.manufacturer}`.toLowerCase().includes(need))
  const one = view.role === 'pharmacy'
  const columns: Column<Loss>[] = [
    { id: 'lost', title: 'Теряем в неделю', label: 'Теряем', value: (g) => g.lost, show: (g) => <b className="bad">{money(g.lost)}</b> },
    ...(one ? [] : [
      { id: 'where', title: tab === 'stopped' ? 'Перестали продавать' : 'Не продают', label: 'Аптек', value: (g: Loss) => g.pharmacies, show: (g: Loss) => `${g.pharmacies} из ${g.of} апт.` },
      { id: 'per', title: 'На одну аптеку', value: (g: Loss) => g.lost / g.pharmacies, show: (g: Loss) => money(Math.round(g.lost / g.pharmacies)) },
    ]),
    { id: 'empty', title: 'Полка пустая', value: (g) => g.empty, show: (g) => (!d.stockReadAt ? '—' : one ? (g.empty ? 'да' : 'нет') : `${g.empty} из ${g.pharmacies}`), none: () => !d.stockReadAt },
  ]
  return (
    <>
      <div className="tools">
        {look !== 'places' && <input className="field find" type="search" placeholder="Название или производитель" value={word} onChange={(e) => setWord(e.target.value)} aria-label="Найти товар" />}
        <Looks value={look} pick={setLook} options={[
          { id: 'table', title: 'Таблица', icon: Table2 }, { id: 'compare', title: 'Сравнение', icon: ChartNoAxesColumn },
          ...(one ? [] : [{ id: 'places' as const, title: 'Кто теряет', icon: Users }]),
        ]} />
      </div>
      {look === 'places' && !one ? <Places d={d} tab={tab} view={view} /> : (
        <div className="panel">
          {!d[tab].length ? <Empty title="Таких товаров нет"><p>Весь основной ассортимент сети здесь продаётся.</p></Empty> : look === 'compare' ? (
            <Compare bad bars={list.map((g) => ({
              id: g.productId, title: g.name, sub: one ? g.manufacturer : `${g.pharmacies} ${plural(g.pharmacies, 'аптека', 'аптеки', 'аптек')}`, value: g.lost, text: money(g.lost), to: `products/${g.productId}`,
            }))} />
          ) : (
            <DataTable
              rows={list} columns={columns} keyOf={(g) => g.productId} to={(g) => `products/${g.productId}`} sort={sort} setSort={setSort}
              name={{ title: 'Товар', value: (g) => g.name, show: (g) => <><b>{g.name}</b><small>{g.manufacturer}</small></> }}
            />
          )}
        </div>
      )}
    </>
  )
}

/** The same loss by who answers for it. */
function Places({ d, tab, view }: { d: Losses; tab: 'stopped' | 'missing'; view: View }) {
  const people = usePeople()
  const levels = levelsOf(view)
  const [by, setBy] = useParam('by', levels, levels[0])
  const rows = useMemo(() => {
    const place = new Map((people.data?.pharmacies ?? []).map((p) => [p.profileId, p]))
    const list = d.pharmacies.flatMap((l) => {
      const p = place.get(l.profileId)
      return p ? [{ ...p, ...l }] : []
    })
    const lost = (x: (typeof list)[number]) => (tab === 'stopped' ? x.stoppedLost : x.missingLost)
    return groupBy(list, by).map((g) => ({ ...g, lost: g.list.reduce((a, x) => a + lost(x), 0) })).filter((g) => g.lost > 0).sort((a, b) => b.lost - a.lost)
  }, [people.data, d.pharmacies, by, tab])
  if (people.isPending) return <Skeleton />
  return (
    <div className="panel">
      {levels.length > 1 && <Tabs label="По кому" value={by} pick={setBy} options={levels.map((id) => ({ id, title: LEVEL_TITLE[id] }))} />}
      <Compare bad bars={rows.map((g) => ({ id: g.id, title: g.title, sub: by === 'pharmacy' ? g.sub : `${g.list.length} апт.`, value: g.lost, text: money(g.lost), to: by === 'pharmacy' ? g.to : `products${g.to}` }))} />
    </div>
  )
}

function Moved({ view, tab }: { view: View; tab: 'fall' | 'rise' | 'promo' }) {
  const q = useReport(view)
  const [sort, setSort] = useSort()
  if (q.isPending) return <Skeleton />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const list = tab === 'fall' ? q.data.fallers : tab === 'rise' ? q.data.risers : q.data.promoProducts
  const columns: Column<Product>[] = [
    { id: 'amount', title: 'Продали за неделю', label: 'За неделю', value: (p) => p.amount, show: (p) => money(p.amount) },
    { id: 'before', title: 'Неделей раньше', label: 'Раньше', value: (p) => p.amountBefore, show: (p) => money(p.amountBefore) },
    { id: 'diff', title: 'Разница', value: (p) => p.amount - p.amountBefore, show: (p) => <b className={p.amount < p.amountBefore ? 'bad' : 'good'}>{p.amount > p.amountBefore ? '+' : ''}{money(p.amount - p.amountBefore)}</b> },
    { id: 'change', title: 'В процентах', label: 'В %', value: (p) => change(p.amount, p.amountBefore), show: (p) => <Change value={change(p.amount, p.amountBefore)} /> },
    { id: 'stock', title: 'Есть в аптеках', label: 'Есть в', value: (p) => p.stockPharmacies, show: (p) => (p.stockPharmacies === null ? '—' : count(p.stockPharmacies)) },
  ]
  return (
    <div className="panel">
      <DataTable
        rows={list} columns={columns} keyOf={(p) => p.productId} to={(p) => `products/${p.productId}`} sort={sort} setSort={setSort} empty="Таких товаров нет"
        name={{ title: 'Товар', value: (p) => p.name, show: (p) => <><b>{p.name}</b><small>{p.manufacturer}</small></> }}
      />
    </div>
  )
}

// ── One product ──

const STATE: Record<SaleState, string> = { stopped: 'Перестали продавать', missing: 'Не продавали месяц', sells: 'Продают', rare: 'Продают редко' }

export function ProductPage({ view }: { view: View }) {
  const { id = '' } = useParams()
  const q = useProduct(view, id)
  const [sort, setSort] = useSort()
  const states = (['stopped', 'missing', 'sells', 'rare'] as const).filter((s) => q.data?.pharmacies.some((p) => p.state === s))
  const [show, setShow] = useParam<SaleState | 'all'>('show', [...states, 'all'], states[0] ?? 'all')
  if (q.isPending) return <><Go to="products" className="link back">Все товары</Go><Skeleton rows={9} /></>
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const d = q.data
  const of = (s: SaleState) => d.pharmacies.filter((p) => p.state === s)
  const stopped = of('stopped')
  const missing = of('missing')
  const empty = stopped.filter((p) => p.stock <= 0).length
  const lostOn = (list: ProductRow[]) => list.reduce((sum, p) => sum + p.lost, 0)
  // The list of products counts only those who stopped, so the big figure here is the same one.
  const lost = lostOn(stopped.length ? stopped : missing)
  const rows = show === 'all' ? d.pharmacies : of(show)
  // Where nothing was sold, «usually» is the loss itself and «this week» is zero: those two columns would only repeat it.
  const idle = show === 'stopped' || show === 'missing'
  const columns: Column<ProductRow>[] = [
    { id: 'lost', title: 'Теряем в неделю', label: 'Теряем', value: (p) => p.lost, show: (p) => (p.lost ? <b className="bad">{money(p.lost)}</b> : '0'), none: (p) => !p.lost },
    ...(idle ? [] : [
      { id: 'usual', title: 'Обычно за неделю', label: 'Обычно', value: (p: ProductRow) => p.usual, show: (p: ProductRow) => money(p.usual) },
      { id: 'week', title: 'На этой неделе', label: 'Сейчас', value: (p: ProductRow) => p.week, show: (p: ProductRow) => money(p.week) },
    ]),
    { id: 'stock', title: 'На полке', value: (p) => p.stock, show: (p) => (!d.stockReadAt ? '—' : p.stock > 0 ? `${count(Math.round(p.stock * 10) / 10)} уп.` : <span className="bad">пусто</span>) },
    { id: 'last', title: 'Последняя продажа', label: 'Продали', value: (p) => p.lastSale, show: (p) => (p.lastSale ? day(p.lastSale) : 'больше 8 недель назад') },
    { id: 'manager', title: 'МАС', left: true, first: 'asc', value: (p) => p.manager || null, show: (p) => glue(p.manager) || '—' },
  ]
  return (
    <>
      <Go to="products" className="link back">Все товары</Go>
      <Title help="products">{d.name}</Title>
      <p className="muted lead">{d.manufacturer}</p>
      <section className="panel verdict">
        <div>
          {stopped.length ? (
            <>
              <p className="say">Перестали продавать {stopped.length} из {d.pharmacies.length} {plural(d.pharmacies.length, 'аптеки', 'аптек', 'аптек')}.{d.stockReadAt && (empty === stopped.length ? ' Во всех полка пустая.' : empty ? ` В ${empty} из них полка пустая, в остальных товар лежит.` : ' Товар на полке есть, но его не продают.')}</p>
              <p>Раньше эти аптеки продавали его каждую неделю, на этой ни разу.</p>
            </>
          ) : missing.length ? <p className="say">{missing.length} {plural(missing.length, 'аптека не продаёт', 'аптеки не продают', 'аптек не продают')} этот товар, хотя он есть в большинстве аптек сети.</p>
            : <p className="say">Продаётся как обычно, потерь нет.</p>}
          {lost > 0 && <p className="big"><span className="muted">Теряем за неделю примерно</span><b className="num bad">{money(lost)}</b></p>}
          {stopped.length > 0 && missing.length > 0 && <p>Ещё {missing.length} {plural(missing.length, 'аптека не продавала', 'аптеки не продавали', 'аптек не продавали')} его месяц, это примерно {money(lostOn(missing))} в неделю.</p>}
        </div>
        <Columns note="Продажи по неделям, наведите на столбик" cols={d.weeks.map((w) => ({ key: w.from, label: day(w.from).replace(/\u00a0(...).*/, ' $1'), value: w.amount, tip: `${period(w.from, w.to)}: ${money(w.amount)}` }))} />
      </section>
      <Tabs label="Какие аптеки" value={show} pick={setShow} options={[...states.map((s) => ({ id: s, title: STATE[s], count: of(s).length })), { id: 'all', title: 'Все аптеки' }]} />
      <div className="panel">
        <DataTable
          rows={rows} columns={columns} keyOf={(p) => p.profileId} to={(p) => `pharmacy/${p.profileId}`} sort={sort} setSort={setSort}
          name={{ title: 'Аптека', value: (p) => p.profileId, show: (p) => <><b>№ {p.profileId}</b><small>{placeOf(p)}</small></> }}
        />
      </div>
    </>
  )
}

/** «3 из 8» with a bar, used by the pages of a pharmacy and of courses. */
export const Share = ({ part, whole }: { part: number; whole: number }) => <span className="with-meter">{percent(share(part, whole))}<Meter part={part} whole={whole} /></span>
