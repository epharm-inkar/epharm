// The table the director is used to from Excel: one row per division (manager, pharmacy), sales against the same
// days before, and next to them what Excel does not have: reviews and how the staff talk to buyers (examples for now).

import { useMemo, useState } from 'react'
import type { HelperPharmacy, HelperReport } from '../api'
import { growth, growthColor, money, signed } from '../format'
import { serviceOf } from '../demo'
import { groupsOf, pharmacyGrowth, type Group } from '../model'
import { nextSort, sortRows, type SortState } from '../sort'

interface Row {
  id: string
  name: string
  hint: string
  amount: number
  before: number
  growth: number | null
  rating: number
  complaints: number
  promo: number
  polite: number
  open?: () => void
}

type Key = 'name' | 'amount' | 'before' | 'growth' | 'rating' | 'complaints' | 'promo' | 'polite'

const COLUMNS: { key: Key; title: string; demo?: boolean }[] = [
  { key: 'name', title: '' },
  { key: 'amount', title: 'Выручка' },
  { key: 'before', title: 'Было' },
  { key: 'growth', title: 'Изменение' },
  { key: 'rating', title: 'Оценка в отзывах', demo: true },
  { key: 'complaints', title: 'Жалоб без ответа', demo: true },
  { key: 'promo', title: 'Предлагают промо', demo: true },
  { key: 'polite', title: 'Вежливость', demo: true },
]

function rowsOf(report: HelperReport, openGroup: (g: Group) => void): { rows: Row[]; first: string } {
  const role = report.scope.role
  if (role === 'manager' || role === 'pharmacy') {
    return {
      first: 'Аптека',
      rows: report.pharmacies.map((p: HelperPharmacy) => ({
        id: String(p.profileId),
        name: `№ ${p.number}`,
        hint: [p.city, p.address].filter(Boolean).join(', '),
        amount: p.figures.amount,
        before: p.figures.amountBefore,
        growth: pharmacyGrowth(p),
        ...serviceOf(`p${p.profileId}`, pharmacyGrowth(p)),
      })),
    }
  }
  return {
    first: role === 'director' ? 'Дивизион' : 'МАС',
    rows: groupsOf(report)
      .filter((g) => g.id !== '—')
      .map((g) => ({
        id: g.id,
        name: g.title,
        hint: role === 'director' ? g.person : `${g.pharmacies.length} аптек`,
        amount: g.amount,
        before: g.before,
        growth: g.growth,
        ...serviceOf(`${g.role}${g.id}`, g.growth),
        open: () => openGroup(g),
      })),
  }
}

export function NetworkTable({ report, openGroup }: { report: HelperReport; openGroup: (g: Group) => void }) {
  const [sort, setSort] = useState<SortState<Key>>(null)
  const { rows, first } = useMemo(() => rowsOf(report, openGroup), [report, openGroup])
  const shown = sortRows(rows, sort)
  const t = report.totals
  const n = Math.max(1, rows.length)
  const avg = (k: 'rating' | 'promo' | 'polite') => rows.reduce((s, r) => s + r[k], 0) / n

  return (
    <div className="hs-table-wrap">
      <table className="hs-table">
        <thead>
          <tr>
            {COLUMNS.map((c) => {
              const dir = sort?.key === c.key ? sort.dir : null
              return (
                <th key={c.key} aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'} className={c.demo ? 'demo' : c.key === 'before' ? 'wide' : undefined}>
                  <button onClick={() => setSort(nextSort(sort, c.key))}>
                    {c.key === 'name' ? first : c.title}
                    <span aria-hidden="true">{dir === 'asc' ? ' ↑' : dir === 'desc' ? ' ↓' : ''}</span>
                    {c.demo && <span className="hint">пример</span>}
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.id} className={r.open ? 'click' : undefined} onClick={r.open} tabIndex={r.open ? 0 : undefined} onKeyDown={(e) => e.key === 'Enter' && r.open?.()}>
              <td>
                <b>{r.name}</b>
                {r.hint && <span className="hint">{r.hint}</span>}
              </td>
              <td>{money(r.amount)}</td>
              <td className="hs-muted wide">{money(r.before)}</td>
              <td><span className="hs-num" style={{ color: growthColor(r.growth) }}>{signed(r.growth)}</span></td>
              <td className="demo" style={{ color: r.rating >= 4.5 ? 'var(--up)' : r.rating < 4 ? 'var(--down)' : undefined }}>{r.rating.toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ★</td>
              <td className="demo" style={{ color: r.complaints > 0 ? 'var(--down)' : undefined }}>{r.complaints}</td>
              <td className="demo" style={{ color: r.promo < 40 ? 'var(--down)' : undefined }}>{r.promo}%</td>
              <td className="demo" style={{ color: r.polite < 85 ? 'var(--warn)' : undefined }}>{r.polite}%</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td><b>Итого</b></td>
            <td><b>{money(t.amount)}</b></td>
            <td className="hs-muted wide">{money(t.amountBefore)}</td>
            <td style={{ color: growthColor(growth(t.amount, t.amountBefore)) }}>{signed(growth(t.amount, t.amountBefore))}</td>
            <td className="demo">{avg('rating').toLocaleString('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ★</td>
            <td className="demo">{rows.reduce((s, r) => s + r.complaints, 0)}</td>
            <td className="demo">{Math.round(avg('promo'))}%</td>
            <td className="demo">{Math.round(avg('polite'))}%</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
