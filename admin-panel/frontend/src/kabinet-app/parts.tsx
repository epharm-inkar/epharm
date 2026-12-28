// What the pages with figures are built of: a title with a «?», a switch of looks, a table, bars to compare, columns by day.

import { useState, type ReactNode } from 'react'
import { CircleHelp } from 'lucide-react'
import { HELP, type HelpId } from './help'
import { DEMO } from './demo/on'
import { Go, useGo } from './nav'
import { sortBy, type Sort } from './sort'
import { Empty, Sheet, SortHead } from './ui'

/** Beside anything made up for the show. */
export const Example = () => DEMO ? null : <span className="chip" title="Данные придуманы для показа">пример</span>

export function Title({ children, help, action, example }: { children: ReactNode; help: HelpId; action?: ReactNode; example?: boolean }) {
  const [open, setOpen] = useState(false)
  const h = HELP[help]
  return (
    <div className="title">
      <h1>{children}</h1>
      {example && <Example />}
      <button className="ask" onClick={() => setOpen(true)} aria-label="Что на этой странице"><CircleHelp size={24} aria-hidden="true" /></button>
      {action && <span className="title-action">{action}</span>}
      {open && (
        <Sheet title={h.title} close={() => setOpen(false)}>
          <h.Scene />
          <dl className="help">{h.points.map(([what, text]) => <div key={what}><dt>{what}</dt><dd>{text}</dd></div>)}</dl>
          <p className="muted help-from">Откуда цифры: {DEMO ? 'в демонстрации всё придумано.' : h.source}</p>
          <button className="btn main" onClick={() => setOpen(false)}>Понятно</button>
        </Sheet>
      )}
    </div>
  )
}

/** The same figures shown another way. */
export function Looks<T extends string>({ value, pick, options }: { value: T; pick: (id: T) => void; options: { id: T; title: string; icon: typeof CircleHelp }[] }) {
  return (
    <div className="looks" role="group" aria-label="Как показать">
      {options.map((o) => (
        <button key={o.id} aria-pressed={o.id === value} onClick={() => pick(o.id)}><o.icon size={18} aria-hidden="true" />{o.title}</button>
      ))}
    </div>
  )
}

/** One subject: its figure, and under it only what has to be done. */
export function Tile({ to, title, value, unit, bad, children }: { to: string; title: ReactNode; value: ReactNode; unit?: string; bad?: boolean; children: ReactNode }) {
  return <li><Go to={to}><span className="tile-title">{title}</span><b className={bad ? 'bad' : ''}>{value}{unit && <i>{unit}</i>}</b><span className="tile-text">{children}</span></Go></li>
}

export function Meter({ part, whole, half = 0 }: { part: number; whole: number; half?: number }) {
  const pct = (n: number) => `${whole > 0 ? (n / whole) * 100 : 0}%`
  return <span className="progress" aria-hidden="true"><i style={{ width: pct(part) }} />{half > 0 && <i className="half" style={{ width: pct(half) }} />}</span>
}

export interface Column<T> {
  id: string
  title: string
  /** Shorter, for a phone. */
  label?: string
  left?: boolean
  first?: 'asc' | 'desc'
  value: (row: T) => number | string | null
  show: (row: T) => ReactNode
  /** Nothing to look at: hidden on a phone. */
  none?: (row: T) => boolean
  foot?: ReactNode
}

const PAGE = 40
/** A long list starts with its first rows; one button shows all of it. */
export function useAll(total: number, first = PAGE) {
  const [open, setOpen] = useState(false)
  return { n: open ? total : first, show: () => setOpen(true) }
}
export const AllButton = ({ all, total }: { all: { n: number; show: () => void }; total: number }) =>
  total > all.n ? <button className="btn more" onClick={all.show}>Показать все {total}</button> : null

export function DataTable<T>({ rows, columns, name, keyOf, to, sort, setSort, total, empty = 'Ничего не нашлось' }: {
  rows: T[]
  columns: Column<T>[]
  name: { title: string; value: (row: T) => number | string | null; show: (row: T) => ReactNode }
  keyOf: (row: T) => string | number
  to?: (row: T) => string | null
  sort: Sort
  setSort: (sort: Sort) => void
  total?: string
  empty?: string
}) {
  const go = useGo()
  const all = useAll(rows.length)
  if (!rows.length) return <Empty title={empty} />
  const value = (row: T, key: string) => (key === 'name' ? name.value(row) : (columns.find((c) => c.id === key)?.value(row) ?? null))
  const list = sortBy(rows, sort, value)
  return (
    <>
      <label className="phone-sort">Сортировка
        <select className="field" value={sort ? `${sort.key}.${sort.dir}` : ''} onChange={(e) => {
          const [key, dir] = e.target.value.split('.')
          setSort(key ? { key, dir: dir === 'asc' ? 'asc' : 'desc' } : null)
        }}>
          <option value="">как в списке</option>
          {columns.filter((c) => c.title).flatMap((c) => [
            <option key={`${c.id}d`} value={`${c.id}.desc`}>{c.title}: сначала больше</option>,
            <option key={`${c.id}a`} value={`${c.id}.asc`}>{c.title}: сначала меньше</option>,
          ])}
        </select>
      </label>
      <div className="table-box">
        <table className="table">
          <thead><tr>
            <SortHead id="name" sort={sort} set={setSort} first="asc">{name.title}</SortHead>
            {columns.map((c) => <SortHead key={c.id} id={c.id} sort={sort} set={setSort} first={c.first} className={c.left ? undefined : 'r'}>{c.title}</SortHead>)}
          </tr></thead>
          <tbody>
            {list.slice(0, all.n).map((row) => {
              const href = to?.(row)
              return (
                <tr key={keyOf(row)} className={href ? 'open' : undefined} onClick={href ? (e) => { if (!(e.target as HTMLElement).closest('a,button')) go(href) } : undefined}>
                  <th scope="row">{href ? <Go to={href} className="cell-link">{name.show(row)}</Go> : <span className="cell-link">{name.show(row)}</span>}</th>
                  {columns.map((c) => <td key={c.id} className={`${c.left ? '' : 'r num'}${c.none?.(row) ? ' zero' : ''}`} data-label={c.label ?? c.title}>{c.show(row)}</td>)}
                </tr>
              )
            })}
          </tbody>
          {total && rows.length > 1 && (
            <tfoot><tr><th scope="row">{total}</th>{columns.map((c) => <td key={c.id} className={c.left ? '' : 'r num'} data-label={c.label ?? c.title}>{c.foot}</td>)}</tr></tfoot>
          )}
        </table>
      </div>
      <AllButton all={all} total={list.length} />
    </>
  )
}

export interface Bar {
  id: string | number
  title: string
  sub?: string
  value: number | null
  text: string
  /** The lighter part of the bar, included in `value`. */
  half?: number
  to?: string
}

/** Horizontal bars from the largest down; a value below zero goes to the left of the line. */
export function Compare({ bars, bad, average }: { bars: Bar[]; bad?: boolean; average?: { value: number; text: string } }) {
  const all = useAll(bars.length, 20)
  if (!bars.length) return <Empty title="Сравнивать нечего" />
  const values = bars.map((b) => b.value ?? 0)
  const low = Math.min(0, ...values)
  const span = Math.max(0, ...values) - low || 1
  const at = (v: number) => ((v - low) / span) * 100
  return (
    <div className="compare">
      {average && <p className="average"><i aria-hidden="true" />{average.text}</p>}
      <ul>
        {bars.slice(0, all.n).map((b) => {
          const v = b.value ?? 0
          const inside = (
            <>
              <span className="who-cell"><b>{b.title}</b>{b.sub && <small>{b.sub}</small>}</span>
              <span className="track" aria-hidden="true">
                <i className={bad || v < 0 ? 'fall' : ''} style={{ left: `${Math.min(at(0), at(v))}%`, width: `${Math.abs(at(v) - at(0))}%` }} />
                {b.half ? <i className="fall soft" style={{ left: `${at(v - b.half)}%`, width: `${at(v) - at(v - b.half)}%` }} /> : null}
                {average && <em style={{ left: `${at(average.value)}%` }} />}
              </span>
              <span className="num strong">{b.text}</span>
            </>
          )
          return <li key={b.id}>{b.to ? <Go to={b.to}>{inside}</Go> : <span className="line">{inside}</span>}</li>
        })}
      </ul>
      <AllButton all={all} total={bars.length} />
    </div>
  )
}

export interface Col {
  key: string
  label: string
  value: number
  before?: number
  /** Read out when the column is pointed at. */
  tip: string
}

/** Columns by day or week. Pointing at one (or going to it with Tab) reads its figure out under the chart. */
export function Columns({ cols, note, tall }: { cols: Col[]; note: string; tall?: boolean }) {
  const [on, setOn] = useState<string | null>(null)
  const top = Math.max(1, ...cols.flatMap((c) => [c.value, c.before ?? 0]))
  const tip = cols.find((c) => c.key === on)?.tip
  return (
    <figure className="bars">
      <div className={tall ? 'plot tall' : 'plot'} onMouseLeave={() => setOn(null)}>
        {cols.map((c) => (
          <button key={c.key} className={on === c.key ? 'bar on' : 'bar'} onMouseEnter={() => setOn(c.key)} onFocus={() => setOn(c.key)} onBlur={() => setOn(null)} onClick={() => setOn(c.key)} aria-label={c.tip}>
            <span className="col">
              <i style={{ height: `${(Math.max(0, c.value) / top) * 100}%` }} />
              {c.before !== undefined && <em style={{ bottom: `${(c.before / top) * 100}%` }} />}
            </span>
            <small>{c.label}</small>
          </button>
        ))}
      </div>
      <figcaption>{tip ?? note}</figcaption>
    </figure>
  )
}

/** Cards in columns by state; on a phone the columns follow one another. */
export function Board({ columns }: { columns: { id: string; title: string; bad?: boolean; none: string; cards: { id: string; to: string; title: string; text: string; urgent?: boolean; note?: ReactNode }[] }[] }) {
  return (
    <div className="board">
      {columns.map((c) => (
        <section key={c.id} aria-label={c.title}>
          <h3 className={c.bad && c.cards.length ? 'bad' : ''}>{c.title} <span className="muted">{c.cards.length}</span></h3>
          {c.cards.length ? c.cards.slice(0, 30).map((x) => (
            <Go key={x.id} to={x.to} className={x.urgent ? 'ticket urgent' : 'ticket'}><b>{x.title}</b><small>{x.text}</small>{x.note}</Go>
          )) : <p className="muted">{c.none}</p>}
        </section>
      ))}
    </div>
  )
}
