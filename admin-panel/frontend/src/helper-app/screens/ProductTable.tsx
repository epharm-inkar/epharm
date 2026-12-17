// Products as a plain table: before, now, change and in how many pharmacies it is on the shelf. A row opens the product.

import { useState } from 'react'
import type { HelperProduct } from '../api'
import { growth, growthColor, money, signed } from '../format'
import { nextSort, sortRows, type SortState } from '../sort'

type Key = 'name' | 'amountBefore' | 'amount' | 'delta' | 'stock'

interface Row {
  productId: number
  name: string
  manufacturer: string
  promo: boolean
  amountBefore: number
  amount: number
  delta: number
  growth: number | null
  stock: number | null
}

export function ProductTable({ products, of, open, empty }: { products: HelperProduct[]; of: number; open: (id: number) => void; empty: string }) {
  const [sort, setSort] = useState<SortState<Key>>(null)
  if (products.length === 0) return <p className="hs-muted">{empty}</p>
  const rows: Row[] = products.map((p) => ({
    productId: p.productId,
    name: p.name,
    manufacturer: p.manufacturer,
    promo: p.promo,
    amountBefore: p.amountBefore,
    amount: p.amount,
    delta: p.amount - p.amountBefore,
    growth: growth(p.amount, p.amountBefore),
    stock: p.stockPharmacies ?? null,
  }))
  const hasStock = rows.some((r) => r.stock != null)
  const cols: { key: Key; title: string; wide?: boolean }[] = [
    { key: 'name', title: 'Товар' },
    { key: 'amountBefore', title: 'Было', wide: true },
    { key: 'amount', title: 'Стало' },
    { key: 'delta', title: 'Изменение' },
    ...(hasStock ? [{ key: 'stock' as Key, title: 'Есть в аптеках' }] : []),
  ]

  return (
    <div className="hs-table-wrap">
      <table className="hs-table">
        <thead>
          <tr>
            {cols.map((c) => {
              const dir = sort?.key === c.key ? sort.dir : null
              return (
                <th key={c.key} className={c.wide ? 'wide' : undefined} aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}>
                  <button onClick={() => setSort(nextSort(sort, c.key))}>
                    {c.title}
                    <span aria-hidden="true">{dir === 'asc' ? ' ↑' : dir === 'desc' ? ' ↓' : ''}</span>
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {sortRows(rows, sort).map((r) => (
            <tr key={r.productId} className="click" tabIndex={0} onClick={() => open(r.productId)} onKeyDown={(e) => e.key === 'Enter' && open(r.productId)} title="Открыть: где он есть и когда продавался">
              <td>
                <b>{r.name}</b>
                <span className="hint">{[r.manufacturer, r.promo ? 'промо' : ''].filter(Boolean).join(' · ')}</span>
              </td>
              <td className="wide hs-muted">{money(r.amountBefore)}</td>
              <td>{money(r.amount)}</td>
              <td>
                <span className="hs-num" style={{ color: growthColor(r.growth) }}>
                  {r.delta > 0 ? '+' : ''}{money(r.delta)}
                </span>
                <span className="hint">{signed(r.growth)}</span>
              </td>
              {hasStock && (
                <td>
                  <span className="hs-num" style={{ color: r.stock != null && of > 0 && r.stock / of < 0.6 ? 'var(--down)' : undefined }}>
                    {r.stock ?? '—'} из {of}
                  </span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
