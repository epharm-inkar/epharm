// The list of «Эффективность продаж»: one table for pharmacists, pharmacies, cities and divisions, «Итого» on top.
// A heading sorts on the first click, turns the order around on the second and switches sorting off on the third.
// On a phone the growth stands under each figure and the tips under the name; the wide screen gives them columns.

import { IconChevDown } from '@/ui/icons'
import { useT } from '@/i18n'
import { ariaSort } from '@/lib/tableSort'
import { formatKzt } from '@/mocks/fixtures'
import type { SalesFiguresDto } from '@/lib/api-types'
import { percentRu } from './pharmacistUsage'
import { GrowthText } from './SalesGrowth'
import {
  growth,
  nextSalesSort,
  promoShare,
  type Dimension,
  type SalesColumn,
  type SalesRow,
  type SalesSort,
  type SalesSortKey,
} from './salesReport'

interface Props {
  by: Dimension
  rows: (SalesRow & { title: string })[]
  /** Sums of the whole list, not only of this page. */
  totals: { now: SalesFiguresDto; before: SalesFiguresDto }
  /** The number of the first row of the page. */
  from: number
  sort: SalesSort
  onSort: (next: SalesSort) => void
  onOpen: (id: string) => void
}

/** Where each column shows: the growth columns only on a wide screen, the share from a tablet. */
const SHOW: Record<SalesColumn, string> = {
  amount: '',
  amountGrowth: 'hidden lg:table-cell',
  promoAmount: 'hidden sm:table-cell',
  promoGrowth: 'hidden lg:table-cell',
  promoShare: 'hidden md:table-cell',
  tipAmount: 'hidden sm:table-cell',
  tipGrowth: 'hidden lg:table-cell',
}

const GROWTH_OF: Partial<Record<SalesColumn, 'amount' | 'promoAmount' | 'tipAmount'>> = {
  amountGrowth: 'amount',
  promoGrowth: 'promoAmount',
  tipGrowth: 'tipAmount',
}

function Figure({ column, now, before }: { column: SalesColumn; now: SalesFiguresDto; before: SalesFiguresDto }) {
  const of = GROWTH_OF[column]
  if (of) return <GrowthText value={growth(now[of], before[of])} />
  if (column === 'promoShare') {
    const share = promoShare(now)
    return <>{share === null ? '—' : percentRu(share)}</>
  }
  const value = now[column as 'amount' | 'promoAmount' | 'tipAmount']
  // Below a wide screen the growth has no column of its own: it stands under the figure.
  const own = column === 'amount' ? 'amount' : column === 'promoAmount' ? 'promoAmount' : null
  return (
    <>
      <span className="whitespace-nowrap">{formatKzt(value)}</span>
      {own && (
        <span className="block lg:hidden">
          <GrowthText value={growth(now[own], before[own])} />
        </span>
      )}
    </>
  )
}

const COLUMNS: SalesColumn[] = ['amount', 'amountGrowth', 'promoAmount', 'promoGrowth', 'promoShare', 'tipAmount', 'tipGrowth']

export function SalesReportTable({ by, rows, totals, from, sort, onSort, onOpen }: Props) {
  const t = useT()
  const place = by !== 'seller'
  const header = (key: SalesSortKey, className: string) => (
    <th key={key} scope="col" aria-sort={ariaSort(sort, key)} className={`py-2.5 align-bottom ${className}`}>
      <button
        type="button"
        onClick={() => onSort(nextSalesSort(sort, key))}
        title={t('prep.sortHint')}
        data-testid={`sales-sort-${key}`}
        className={`font-bold leading-4 hover:text-ink-900 ${key === 'name' ? 'text-left' : 'text-right'} ${
          sort?.by === key ? 'text-ink-900' : ''
        }`}
      >
        {sort?.by === key && (
          <IconChevDown size={12} className={`mr-0.5 inline ${sort.dir === 'desc' ? '' : 'rotate-180'}`} />
        )}
        {key === 'name' ? t(`subst.col.${by}`) : t(`sales.col.${key}`)}
      </button>
    </th>
  )
  return (
    <table className="w-full text-[13px]" data-testid="sales-table">
      <thead className="hairline border-b">
        <tr className="text-left text-[10px] font-bold text-ink-500 sm:text-[11px] sm:uppercase sm:tracking-[0.04em]">
          <th scope="col" className="w-6 py-2.5 pr-1 align-bottom sm:w-8 sm:pr-2">
            №
          </th>
          {header('name', 'pr-2 sm:pr-3')}
          {COLUMNS.map((column) => header(column, `pl-2 text-right sm:pl-3 ${SHOW[column]}`))}
        </tr>
      </thead>
      <tbody className="divide-y divide-ink-100">
        <tr className="bg-paper-hover font-extrabold" data-testid="sales-total">
          <td />
          <td className="py-2.5 pr-2 text-ink-900 sm:pr-3">{t('sales.total')}</td>
          {COLUMNS.map((column) => (
            <td key={column} className={`num py-2.5 pl-2 text-right text-ink-900 sm:pl-3 ${SHOW[column]}`}>
              <Figure column={column} now={totals.now} before={totals.before} />
            </td>
          ))}
        </tr>
        {rows.map((row, i) => (
          <tr key={row.id || 'none'} className="hover:bg-paper-hover" data-testid={`sales-row-${row.id || 'none'}`}>
            <td className="num py-2.5 pr-1 align-top text-[12px] font-bold text-ink-400 sm:pr-2">{from + i}</td>
            <td className="py-2.5 pr-2 align-top [overflow-wrap:anywhere] sm:pr-3">
              {place ? (
                <button
                  type="button"
                  onClick={() => onOpen(row.id)}
                  aria-label={t('subst.open', { v: row.title })}
                  className="min-h-8 break-words text-left font-extrabold text-brand-green-700 underline-offset-2 hover:underline"
                >
                  {row.title}
                </button>
              ) : (
                <div className="break-words font-extrabold text-ink-900">{row.title}</div>
              )}
              {row.sub && <div className="text-[11px] text-ink-500">{row.sub}</div>}
              {by !== 'seller' && by !== 'pharmacy' && (
                <div className="text-[11px] text-ink-500">{t('subst.pharmaciesN', { n: row.pharmacies })}</div>
              )}
              {/* A phone has room for one column of figures: promo and tips stand under the name. */}
              <div className="text-[11px] text-ink-500 sm:hidden">
                <span className="whitespace-nowrap">{t('sales.promoUnder', { v: formatKzt(row.now.promoAmount) })}</span>{' '}
                <GrowthText value={growth(row.now.promoAmount, row.before.promoAmount)} className="text-[11px]" />
              </div>
              {row.now.tipAmount > 0 && (
                <div className="whitespace-nowrap text-[11px] text-ink-500 sm:hidden">
                  {t('sales.tipsUnder', { v: formatKzt(row.now.tipAmount) })}
                </div>
              )}
            </td>
            {COLUMNS.map((column) => (
              <td
                key={column}
                className={`num py-2.5 pl-2 text-right align-top sm:pl-3 ${SHOW[column]} ${
                  column === 'amount' ? 'font-bold text-ink-900' : 'text-ink-600'
                }`}
              >
                <Figure column={column} now={row.now} before={row.before} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
