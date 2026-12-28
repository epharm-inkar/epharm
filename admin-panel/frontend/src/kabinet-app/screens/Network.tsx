// Every division head, manager or pharmacy in one table, sorted by any column.

import { useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useOverview, type View } from '../api'
import { money, percent, period, stars } from '../format'
import { cell, rowsOf, total, type Level, type Row } from '../groups'
import { Go, viewKey } from '../nav'
import { sortBy, type Sort } from '../sort'
import { Change, Empty, Failed, Skeleton, SortHead, Tabs } from '../ui'

const LEVELS: { id: Level; title: string }[] = [
  { id: 'division', title: 'Дивизионеры' },
  { id: 'manager', title: 'МАС' },
  { id: 'pharmacy', title: 'Аптеки' },
]
const COLUMNS: [string, string][] = [
  ['amount', 'Продажи за неделю'], ['change', 'К прошлой'], ['rating', 'Рейтинг 2ГИС'], ['negative', 'Плохих за месяц'],
  ['course', 'Прошли курс'], ['complaints', 'Жалобы'], ['tasks', 'Задания'],
]

export function Network({ view }: { view: View }) {
  const q = useOverview(view)
  const [sp, setSp] = useSearchParams()
  const levels = view.role === 'director' ? LEVELS : view.role === 'division' ? LEVELS.slice(1) : LEVELS.slice(2)
  const level = levels.find((l) => l.id === sp.get('by'))?.id ?? levels[0].id
  const raw = sp.get('sort')
  const sort = useMemo<Sort>(() => {
    if (!raw) return null
    const up = raw.endsWith('.desc') ? 'desc' : 'asc'
    return { key: raw.replace(/\.(asc|desc)$/, ''), dir: up }
  }, [raw])
  const need = sp.get('q') ?? ''
  const put = (k: string, v: string | null) => {
    const next = new URLSearchParams(sp)
    if (v) next.set(k, v)
    else next.delete(k)
    setSp(next, { replace: true })
  }

  const rows = useMemo(() => {
    const s = need.trim().toLowerCase()
    const list = rowsOf(q.data?.pharmacies ?? [], level).filter((r) => !s || `${r.title} ${r.sub}`.toLowerCase().includes(s))
    return sortBy(list, sort, cell)
  }, [q.data, level, need, sort])

  if (q.isPending) return <><h1>Аптеки</h1><Skeleton rows={9} /></>
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const all = total(q.data.pharmacies)
  const setSort = (s: Sort) => put('sort', s ? `${s.key}.${s.dir}` : null)

  return (
    <>
      <h1>Аптеки</h1>
      <p className="muted lead">Продажи за {period(q.data.from, q.data.to)}. Рейтинг и отзывы из 2ГИС, плохим считается отзыв на 1–2 звезды.</p>
      <div className="tools">
        {levels.length > 1 && <Tabs label="Показать" value={level} options={levels} pick={(id) => put('by', id)} />}
        <input className="field" type="search" placeholder={level === 'pharmacy' ? 'Номер, город или улица' : 'Фамилия'} value={need} onChange={(e) => put('q', e.target.value)} aria-label="Найти в таблице" />
        <label className="phone-sort">Сортировка
          <select className="field" value={sort ? `${sort.key}.${sort.dir}` : ''} onChange={(e) => put('sort', e.target.value || null)}>
            <option value="">как в списке</option>
            <option value="change.asc">сначала упавшие продажи</option>
            <option value="change.desc">сначала выросшие продажи</option>
            <option value="rating.asc">сначала низкий рейтинг</option>
            <option value="negative.desc">больше плохих отзывов</option>
            <option value="course.asc">сначала не прошли курс</option>
            <option value="tasks.desc">больше заданий и просрочек</option>
          </select>
        </label>
      </div>
      {rows.length === 0 ? (
        <Empty title="Ничего не нашлось"><p>Проверьте написание или очистите поиск.</p><button className="btn" onClick={() => put('q', null)}>Очистить поиск</button></Empty>
      ) : (
        <div className="table-box">
          <table className="table network">
            <thead>
              <tr>
                <SortHead id="title" sort={sort} set={setSort} first="asc">{level === 'pharmacy' ? 'Аптека' : 'Кто'}</SortHead>
                {COLUMNS.map(([id, title]) => <SortHead key={id} id={id} sort={sort} set={setSort} className="r">{title}</SortHead>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => <Line key={r.id} r={r} />)}
            </tbody>
            {!need && rows.length > 1 && (
              <tfoot><Cells r={all} first={<b>Итого</b>} /></tfoot>
            )}
          </table>
        </div>
      )}
    </>
  )
}

function Line({ r }: { r: Row }) {
  const to = r.view.role === 'pharmacy' ? `pharmacy/${r.id}` : `network?as=${encodeURIComponent(viewKey(r.view))}`
  return <Cells r={r} first={<Go to={to} className="cell-link"><b>{r.title}</b><small>{r.sub}</small></Go>} />
}

function Cells({ r, first }: { r: Row; first: ReactNode }) {
  return (
    <tr>
      <th scope="row">{first}</th>
      <td className="r num" data-label="Продажи">{money(r.amount)}</td>
      <td className="r" data-label="К прошлой"><Change value={r.change} /></td>
      <td className="r num" data-label="Рейтинг">{stars(r.rating)}</td>
      <td className="r num" data-label="Плохих">{r.reviews ? `${r.negative} из ${r.reviews}` : '—'}</td>
      <td className="r num" data-label="Курс">{percent(r.course)}</td>
      <td className={`r num ${r.complaints ? 'bad' : 'zero'}`} data-label="Жалобы">{r.complaints}</td>
      <td className={`r num ${r.late ? 'bad' : r.tasks ? '' : 'zero'}`} data-label="Задания">{r.tasks}{r.late ? `, ${r.late} проср.` : ''}</td>
    </tr>
  )
}
