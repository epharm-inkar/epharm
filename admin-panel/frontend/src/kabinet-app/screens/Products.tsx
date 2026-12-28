import { useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useProduct, useReport, type Gap, type Product, type View } from '../api'
import { change, count, day, money, period, plural, when } from '../format'
import { placeOf } from '../groups'
import { Go, useGo } from '../nav'
import { sortBy, type Sort } from '../sort'
import { Change, Empty, Failed, Skeleton, SortHead, Tabs } from '../ui'

type Tab = 'stopped' | 'missing' | 'fall' | 'rise' | 'promo'
const NOTE: Record<Tab, string> = {
  stopped: 'Раньше продавались, а за последнюю неделю ни одной продажи. Чаще всего товар закончился.',
  missing: 'Продаются в большинстве аптек сети, а здесь за четыре недели ни разу.',
  fall: 'Где выручка упала сильнее всего по сравнению с прошлой неделей.',
  rise: 'Где выручка выросла сильнее всего: проверьте, что запаса хватит.',
  promo: 'Товары, за которые фармацевту платят бонус.',
}

export function Products({ view }: { view: View }) {
  const q = useReport(view)
  const [sp, setSp] = useSearchParams()
  const tab = (Object.keys(NOTE) as Tab[]).find((t) => t === sp.get('tab')) ?? 'stopped'
  if (q.isPending) return <><h1>Товары</h1><Skeleton rows={9} /></>
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const d = q.data
  const pick = (id: Tab) => setSp((p) => { p.set('tab', id); return p }, { replace: true })
  return (
    <>
      <h1>Товары</h1>
      <p className="muted lead">Неделя {period(d.from, d.to)}{d.stockReadAt ? `, остатки прочитаны ${when(d.stockReadAt)}` : ''}</p>
      <Tabs label="Какие товары" value={tab} pick={pick} options={[
        { id: 'stopped', title: 'Перестали продаваться' }, { id: 'missing', title: 'Нет в аптеках' }, { id: 'fall', title: 'Упали' }, { id: 'rise', title: 'Выросли' }, { id: 'promo', title: 'С бонусом' },
      ]} />
      <p className="muted">{NOTE[tab]}</p>
      {tab === 'stopped' || tab === 'missing'
        ? <Gaps list={d.gaps[tab]} one={view.role === 'pharmacy'} />
        : <Moved list={tab === 'fall' ? d.fallers : tab === 'rise' ? d.risers : d.promoProducts} />}
    </>
  )
}

function Gaps({ list, one }: { list: Gap[]; one: boolean }) {
  if (!list.length) return <Empty title="Таких товаров нет"><p>Весь основной ассортимент сети здесь продаётся.</p></Empty>
  return (
    <ul className="list">
      {list.map((g) => (
        <li key={g.productId}>
          <span><b>{g.name}</b><small>{one ? '' : `${g.pharmacies} ${plural(g.pharmacies, 'аптека', 'аптеки', 'аптек')} из ${g.of}, `}обычно {money(g.weeklyPerPharmacy)} в неделю с аптеки</small></span>
          <Go to={`products/${g.productId}`} className="btn" label={`Где именно: ${g.name}`}>Где именно</Go>
        </li>
      ))}
    </ul>
  )
}

function Moved({ list }: { list: Product[] }) {
  if (!list.length) return <Empty title="Таких товаров нет" />
  return (
    <ul className="list people">
      {list.map((p) => (
        <li key={p.productId}>
          <Go to={`products/${p.productId}`}>
            <span className="grow"><b>{p.name}</b><small>{p.manufacturer}{p.stockPharmacies !== null ? `. Есть в ${count(p.stockPharmacies)} апт.` : ''}</small></span>
            <span className="fact"><b className="num">{money(p.amount)}</b><small><Change value={change(p.amount, p.amountBefore)} /></small></span>
          </Go>
        </li>
      ))}
    </ul>
  )
}

type Row = { profileId: number; city: string; address: string; manager: string; stock: number; lastSale: string | null; amount: number; amountBefore: number }
const value = (r: Row, k: string) =>
  k === 'title' ? r.profileId : k === 'manager' ? r.manager : k === 'stock' ? r.stock : k === 'last' ? r.lastSale : k === 'amount' ? r.amount : change(r.amount, r.amountBefore)

export function ProductPage({ view }: { view: View }) {
  const { id = '' } = useParams()
  const q = useProduct(view, id)
  const go = useGo()
  const [only, setOnly] = useState<'out' | 'all'>('out')
  const [sort, setSort] = useState<Sort>(null)
  const rows = useMemo(() => {
    const list = q.data?.pharmacies ?? []
    return sortBy(only === 'out' ? list.filter((p) => p.stock <= 0) : list, sort, value)
  }, [q.data, only, sort])
  if (q.isPending) return <Skeleton rows={9} />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const d = q.data
  const out = d.pharmacies.filter((p) => p.stock <= 0)
  const give = () => go(`tasks/new?title=${encodeURIComponent(`Заказать ${d.name}`.slice(0, 160))}${out.length <= 60 ? `&pharmacy=${out.map((p) => p.profileId).join(',')}` : ''}`)
  return (
    <>
      <Go to="products" className="link back">Все товары</Go>
      <h1>{d.name}</h1>
      <p className="muted lead">{d.manufacturer}. За {period(d.from, d.to)} продали на {money(d.amount)}, это <Change value={change(d.amount, d.amountBefore)} /> к четырём неделям раньше.</p>
      <div className="tools">
        <Tabs label="Какие аптеки" value={only} pick={setOnly} options={[{ id: 'out', title: 'Где нет', count: out.length }, { id: 'all', title: 'Все аптеки' }]} />
        {out.length > 0 && <button className="btn main" onClick={give}>Дать задание заказать</button>}
      </div>
      {!d.stockReadAt && <p className="muted">Остатки ещё не читались, видны только продажи.</p>}
      {rows.length === 0 ? <Empty title="Есть во всех аптеках" /> : (
        <div className="table-box">
          <table className="table">
            <thead><tr>
              <SortHead id="title" sort={sort} set={setSort} first="asc">Аптека</SortHead>
              <SortHead id="manager" sort={sort} set={setSort} first="asc">МАС</SortHead>
              <SortHead id="stock" sort={sort} set={setSort} className="r">Остаток</SortHead>
              <SortHead id="last" sort={sort} set={setSort} className="r">Последняя продажа</SortHead>
              <SortHead id="amount" sort={sort} set={setSort} className="r">Продажи</SortHead>
              <SortHead id="change" sort={sort} set={setSort} className="r">К прошлым 4 неделям</SortHead>
            </tr></thead>
            <tbody>{rows.map((p) => (
              <tr key={p.profileId}>
                <th scope="row"><Go to={`pharmacy/${p.profileId}`} className="cell-link"><b>№ {p.profileId}</b><small>{placeOf(p)}</small></Go></th>
                <td data-label="МАС">{p.manager || '—'}</td>
                <td className={`r num ${p.stock > 0 ? '' : 'bad'}`} data-label="Остаток">{p.stock > 0 ? `${count(Math.round(p.stock * 10) / 10)} уп.` : 'нет'}</td>
                <td className="r" data-label="Последняя продажа">{p.lastSale ? day(p.lastSale) : 'не продавался'}</td>
                <td className="r num" data-label="Продажи">{money(p.amount)}</td>
                <td className="r" data-label="Изменение"><Change value={change(p.amount, p.amountBefore)} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  )
}
