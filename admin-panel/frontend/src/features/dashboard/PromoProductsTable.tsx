// The rows of «Отчёт по промо-товарам»: a table with an «Итого» row on a wide screen, one block per product below it
// (seven columns of figures do not fit a phone). A row opens in place into its substitutions and cross-sells.

import { Fragment, useState } from 'react'
import { IconChevDown, IconChevRight } from '@/ui/icons'
import { Select } from '@/ui'
import { useT } from '@/i18n'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { ariaSort } from '@/lib/tableSort'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import type { PromoProductRowDto } from '@/lib/api-types'
import { qtyRu } from './pharmacistReport'
import { WIDE_REPORT } from './PharmacistReportTable'
import { PromoOffers } from './PromoOffers'
import { TrendText } from './PromoTrend'
import {
  PROMO_COLUMNS,
  conversion,
  nextPromoSort,
  type PromoColumn,
  type PromoSort,
  type PromoSortKey,
  type PromoTotals,
} from './promoProductsReport'

interface Props {
  rows: PromoProductRowDto[]
  /** Sums of the whole list, not only of this page. */
  totals: PromoTotals
  /** The number of the first row of the page. */
  from: number
  sort: PromoSort
  onSort: (next: PromoSort) => void
  comparable: boolean
  openId: string | null
  onOpen: (id: string) => void
}

export function PromoProductsTable(props: Props) {
  const wide = useMediaQuery(WIDE_REPORT)
  return wide ? <WideTable {...props} /> : <NarrowList {...props} />
}

function Thumb({ src }: { src: string | null }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) return <span className="h-9 w-9 shrink-0 rounded-md bg-ink-100" aria-hidden />
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
      className="h-9 w-9 shrink-0 rounded-md border border-ink-100 bg-paper-card object-contain"
    />
  )
}

function Name({ row }: { row: PromoProductRowDto }) {
  return (
    <span className="flex min-w-0 items-start gap-2.5">
      <Thumb src={row.image} />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className="block font-extrabold text-ink-900">{row.title}</span>
        <span className="block text-[11px] text-ink-500">
          {[row.productName, row.brand].filter(Boolean).join(' · ')}
        </span>
      </span>
    </span>
  )
}

function Cell({ row, column, comparable }: { row: PromoProductRowDto; column: PromoColumn; comparable: boolean }) {
  const t = useT()
  switch (column) {
    case 'packs':
      return <>{qtyRu(row.packs)}</>
    case 'amount':
      return <>{formatKzt(row.amount)}</>
    case 'receipts':
    case 'pharmacies':
    case 'shown':
      return <>{formatNum(row[column])}</>
    case 'trend':
      return <TrendText row={row} comparable={comparable} />
    case 'done': {
      const pct = conversion(row.shown, row.done)
      return (
        <>
          {formatNum(row.done)}
          {pct !== null && <span className="block text-[11px] font-medium text-ink-500">{t('pp.conv', { n: pct })}</span>}
        </>
      )
    }
  }
}

const totalText = (totals: PromoTotals, column: PromoColumn) => {
  switch (column) {
    case 'packs':
      return qtyRu(totals.packs)
    case 'amount':
      return formatKzt(totals.amount)
    case 'receipts':
      return formatNum(totals.receipts)
    case 'shown':
      return formatNum(totals.shown)
    case 'done':
      return formatNum(totals.done)
    default:
      return ''
  }
}

function WideTable({ rows, totals, from, sort, onSort, comparable, openId, onOpen }: Props) {
  const t = useT()
  const header = (by: PromoSortKey, right: boolean) => (
    <th
      key={by}
      scope="col"
      aria-sort={ariaSort(sort, by)}
      className={`py-2 align-bottom ${right ? 'pl-3 text-right' : 'w-[30%] pr-3'}`}
    >
      <button
        type="button"
        onClick={() => onSort(nextPromoSort(sort, by))}
        title={t('prep.sortHint')}
        data-testid={`pp-sort-${by}`}
        className={`font-bold leading-4 hover:text-ink-900 ${right ? 'max-w-[120px] text-right' : 'text-left'} ${
          sort?.by === by ? 'text-ink-900' : ''
        }`}
      >
        {sort?.by === by && (
          <IconChevDown size={12} className={`mr-0.5 inline ${sort.dir === 'desc' ? '' : 'rotate-180'}`} />
        )}
        {t(`pp.col.${by}`)}
      </button>
    </th>
  )
  return (
    <table className="w-full text-[13px]" data-testid="pp-table">
      <thead className="hairline border-b">
        <tr className="text-left text-[12px] text-ink-500">
          <th scope="col" className="w-9 py-2 pl-2 pr-2 align-bottom">
            №
          </th>
          {header('title', false)}
          {PROMO_COLUMNS.map((column) => header(column, true))}
          <th scope="col" className="w-9" aria-label={t('prep.openCol')} />
        </tr>
      </thead>
      <tbody className="divide-y divide-ink-100">
        <tr className="bg-paper-hover font-extrabold text-ink-900" data-testid="pp-total">
          <td />
          <td className="py-2.5 pr-3">{t('pp.total', { n: formatNum(totals.products) })}</td>
          {PROMO_COLUMNS.map((column) => (
            <td key={column} className="num whitespace-nowrap py-2.5 pl-3 text-right">
              {totalText(totals, column)}
            </td>
          ))}
          <td />
        </tr>
        {rows.map((row, i) => {
          const open = openId === row.id
          return (
            <Fragment key={row.id}>
              <tr
                id={`pp-row-${row.id}`}
                className={`cursor-pointer ${open ? 'bg-paper-hover' : 'hover:bg-paper-hover'}`}
                onClick={() => onOpen(row.id)}
                data-testid={`pp-row-${row.id}`}
              >
                <td className="num py-2.5 pl-2 pr-2 align-top text-[12px] font-bold text-ink-400">{from + i}</td>
                <td className="py-2 pr-3">
                  <Name row={row} />
                </td>
                {PROMO_COLUMNS.map((column) => (
                  <td
                    key={column}
                    className={`num whitespace-nowrap py-2.5 pl-3 text-right align-top ${
                      column === 'done' && row.done > 0
                        ? 'font-extrabold text-brand-green-700'
                        : column === 'trend' || row[column] > 0
                          ? 'text-ink-900'
                          : 'text-ink-400'
                    }`}
                  >
                    <Cell row={row} column={column} comparable={comparable} />
                  </td>
                ))}
                <td className="py-1.5 pl-1 text-right align-top">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-label={t('pp.open', { v: row.title })}
                    title={t('pp.open', { v: row.title })}
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpen(row.id)
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-500 hover:bg-ink-100 hover:text-ink-900"
                  >
                    {open ? <IconChevDown size={16} /> : <IconChevRight size={16} />}
                  </button>
                </td>
              </tr>
              {open && (
                <tr data-testid={`pp-open-${row.id}`}>
                  <td colSpan={PROMO_COLUMNS.length + 3} className="bg-paper-hover p-0">
                    <PromoOffers row={row} />
                  </td>
                </tr>
              )}
            </Fragment>
          )
        })}
      </tbody>
    </table>
  )
}

const DEFAULT_ORDER = 'default'

function NarrowList({ rows, totals, from, sort, onSort, comparable, openId, onOpen }: Props) {
  const t = useT()
  return (
    <>
      <label className="mb-2 flex flex-col gap-1 text-[12px] font-semibold text-ink-500 sm:max-w-[280px]">
        {t('prep.sortBy')}
        <Select
          value={sort?.by ?? DEFAULT_ORDER}
          ariaLabel={t('prep.sortBy')}
          onChange={(value) => {
            if (value === DEFAULT_ORDER) return onSort(null)
            const by = value as PromoSortKey
            onSort({ by, dir: by === 'title' ? 'asc' : 'desc' })
          }}
          options={[
            { value: DEFAULT_ORDER, label: t('pp.sortDefault') },
            ...(['title', ...PROMO_COLUMNS] as const).map((by) => ({ value: by, label: t(`pp.col.${by}`) })),
          ]}
        />
      </label>
      <dl
        className="hairline mb-1 grid grid-cols-2 gap-x-4 gap-y-2 rounded-md border bg-paper-hover p-3 text-[13px] sm:grid-cols-4"
        data-testid="pp-total"
      >
        <Figure label={t('pp.total', { n: formatNum(totals.products) })} value={formatKzt(totals.amount)} note={t('pp.pcs', { n: qtyRu(totals.packs) })} />
        <Figure label={t('pp.col.receipts')} value={formatNum(totals.receipts)} />
        <Figure label={t('pp.col.shown')} value={formatNum(totals.shown)} />
        <Figure label={t('pp.col.done')} value={formatNum(totals.done)} />
      </dl>
      <ul className="divide-y divide-ink-100" data-testid="pp-list">
        {rows.map((row, i) => {
          const open = openId === row.id
          const pct = conversion(row.shown, row.done)
          return (
            <li key={row.id} id={`pp-row-${row.id}`} className="py-3" data-testid={`pp-row-${row.id}`}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => onOpen(row.id)}
                className="flex min-h-11 w-full items-start gap-2 text-left"
              >
                <span className="num w-6 shrink-0 pt-0.5 text-[12px] font-bold text-ink-400">{from + i}</span>
                <span className="min-w-0 flex-1">
                  <Name row={row} />
                </span>
                <span className="shrink-0 pt-0.5 text-ink-500">
                  {open ? <IconChevDown size={18} /> : <IconChevRight size={18} />}
                </span>
              </button>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 pl-8 text-[13px] sm:grid-cols-4">
                <Figure label={t('pp.cardSold')} value={formatKzt(row.amount)} note={t('pp.pcs', { n: qtyRu(row.packs) })} />
                <Figure
                  label={t('pp.cardWhere')}
                  value={t('pp.cardReceipts', { n: formatNum(row.receipts) })}
                  note={t('pp.cardPharmacies', { n: formatNum(row.pharmacies) })}
                />
                <div className="min-w-0">
                  <dt className="text-[12px] text-ink-500">{t('pp.col.trend')}</dt>
                  <dd className="text-[13px]">
                    <TrendText row={row} comparable={comparable} />
                  </dd>
                </div>
                <Figure
                  label={t('pp.cardTips')}
                  value={t('prep.cardShown', { n: formatNum(row.shown) })}
                  note={t('pp.cardDone', { n: formatNum(row.done), c: pct === null ? '' : ` (${pct}%)` })}
                  strong={row.done > 0}
                />
              </dl>
              {open && (
                <div className="mt-3 rounded-md bg-paper-hover">
                  <PromoOffers row={row} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

function Figure({ label, value, note, strong }: { label: string; value: string; note?: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-ink-500">{label}</dt>
      <dd className="num font-bold text-ink-900">{value}</dd>
      {note && <dd className={`num ${strong ? 'font-extrabold text-brand-green-700' : 'text-ink-600'}`}>{note}</dd>}
    </div>
  )
}
