// The rows of «Отчёт по фармацевтам»: Sasha's table on a wide screen with an «Итого» row on top, one block per pharmacist
// below it (eight columns of figures do not fit a phone). A row opens in place into its tips and receipts.

import { Fragment } from 'react'
import { IconChevDown, IconChevRight } from '@/ui/icons'
import { Select } from '@/ui'
import { useT } from '@/i18n'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import type { PeriodParams } from '@/lib/queries/dashboard'
import { PharmacistEvents } from './PharmacistEvents'
import { ariaSort } from '@/lib/tableSort'
import {
  REPORT_COLUMNS,
  nextSort,
  qtyRu,
  type ReportColumn,
  type ReportGroup,
  type ReportRow,
  type ReportSort,
  type ReportSortKey,
  type ReportTotals,
} from './pharmacistReport'

interface Props {
  by: ReportGroup
  rows: ReportRow[]
  /** Sums of the whole list, not only of this page. */
  totals: ReportTotals
  /** The number of the first row of the page. */
  from: number
  sort: ReportSort
  onSort: (next: ReportSort) => void
  period: PeriodParams
  openId: string | null
  onOpen: (id: string) => void
}

const MONEY: readonly ReportColumn[] = ['amount', 'promoAmount', 'bonus']
const cellText = (row: Record<ReportColumn, number>, column: ReportColumn) =>
  MONEY.includes(column) ? formatKzt(Math.round(row[column])) : qtyRu(row[column])

/** Many pharmacy names already hold their city: it is not written twice. */
const placeOf = (row: ReportRow) =>
  row.city && !row.pharmacyName.includes(row.city)
    ? [row.pharmacyName, row.city].filter(Boolean).join(', ')
    : row.pharmacyName

/** Active days belong to one person: a place has none. */
const columnsOf = (by: ReportGroup) => REPORT_COLUMNS.filter((column) => by === 'seller' || column !== 'activeDays')

/** From this width the report is a table with headings; below it a block per pharmacist and a sort list. */
export const WIDE_REPORT = '(min-width: 1280px)'

export function PharmacistReportTable(props: Props) {
  // One of the two is mounted, so an opened row asks the server once.
  const wide = useMediaQuery(WIDE_REPORT)
  return wide ? <WideTable {...props} /> : <NarrowList {...props} />
}

function WideTable({ by: group, rows, totals, from, sort, onSort, period, openId, onOpen }: Props) {
  const t = useT()
  const header = (by: ReportSortKey, right: boolean) => (
    <th
      key={by}
      scope="col"
      aria-sort={ariaSort(sort, by)}
      className={`py-2 align-bottom ${right ? 'pl-3 text-right' : 'w-[26%] pr-3'}`}
    >
      <button
        type="button"
        onClick={() => onSort(nextSort(sort, by))}
        title={t('prep.sortHint')}
        data-testid={`prep-sort-${by}`}
        className={`font-bold leading-4 hover:text-ink-900 ${right ? 'max-w-[120px] text-right' : 'text-left'} ${
          sort?.by === by ? 'text-ink-900' : ''
        }`}
      >
        {/* Before the words: the heading ends exactly where the figures under it end. */}
        {sort?.by === by && (
          <IconChevDown size={12} className={`mr-0.5 inline ${sort.dir === 'desc' ? '' : 'rotate-180'}`} />
        )}
        {by === 'name' ? t(`subst.col.${group}`) : t(`prep.col.${by}`)}
        {by === 'accepted' && (
          <span className="block text-[11px] font-medium tracking-normal text-ink-500">{t('prep.acceptedTime')}</span>
        )}
        {by === 'bonus' && (
          <span className="block text-[11px] font-medium tracking-normal text-ink-500">{t('prep.bonusNote')}</span>
        )}
      </button>
    </th>
  )
  return (
    <table className="w-full text-[13px]" data-testid="prep-table">
      <thead className="hairline border-b">
        <tr className="text-left text-[12px] text-ink-500">
          <th scope="col" className="w-9 py-2 pl-2 pr-2 align-bottom">
            №
          </th>
          {header('name', false)}
          {columnsOf(group).map((column) => header(column, true))}
          <th scope="col" className="w-9" aria-label={t('prep.openCol')} />
        </tr>
      </thead>
      <tbody className="divide-y divide-ink-100">
        <tr className="bg-paper-hover font-extrabold text-ink-900" data-testid="prep-total">
          <td />
          <td className="py-2.5 pr-3">{t('prep.total', { n: formatNum(totals.people) })}</td>
          {columnsOf(group).map((column) => (
            <td key={column} className="num whitespace-nowrap py-2.5 pl-3 text-right">
              {column === 'activeDays' ? '' : cellText(totals, column)}
            </td>
          ))}
          <td />
        </tr>
        {rows.map((row, i) => {
          const open = openId === row.id
          return (
            <Fragment key={row.id || 'none'}>
              <tr
                className={`cursor-pointer ${open ? 'bg-paper-hover' : 'hover:bg-paper-hover'}`}
                onClick={() => onOpen(row.id)}
                data-testid={`prep-row-${row.id}`}
              >
                <td className="num py-2.5 pl-2 pr-2 align-top text-[12px] font-bold text-ink-400">{from + i}</td>
                <td className="py-2.5 pr-3 [overflow-wrap:anywhere]">
                  <div className="font-extrabold text-ink-900">{row.name}</div>
                  <div className="text-[11px] text-ink-500">{placeOf(row)}</div>
                  {row.people !== undefined && (
                    <div className="text-[11px] text-ink-500">{t('prep.people', { n: formatNum(row.people) })}</div>
                  )}
                </td>
                {columnsOf(group).map((column) => (
                  <td
                    key={column}
                    className={`num whitespace-nowrap py-2.5 pl-3 text-right align-top ${
                      column === 'accepted' && row.accepted > 0
                        ? 'font-extrabold text-brand-green-700'
                        : row[column] > 0
                          ? 'text-ink-900'
                          : 'text-ink-400'
                    }`}
                  >
                    {cellText(row, column)}
                  </td>
                ))}
                <td className="py-1.5 pl-1 text-right align-top">
                  <button
                    type="button"
                    aria-expanded={group === 'seller' ? open : undefined}
                    aria-label={t(group === 'seller' ? 'prep.open' : 'subst.open', { v: row.name })}
                    title={t(group === 'seller' ? 'prep.open' : 'subst.open', { v: row.name })}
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
                <tr data-testid={`prep-open-${row.id}`}>
                  <td colSpan={columnsOf(group).length + 3} className="bg-paper-hover p-0">
                    <PharmacistEvents id={row.id} period={period} />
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

function NarrowList({ by: group, rows, totals, from, sort, onSort, period, openId, onOpen }: Props) {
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
            const by = value as ReportSortKey
            onSort({ by, dir: by === 'name' ? 'asc' : 'desc' })
          }}
          options={[
            { value: DEFAULT_ORDER, label: t('prep.sortDefault') },
            ...(['name', ...columnsOf(group)] as const).map((by) => ({
              value: by,
              label: by === 'name' ? t(`subst.col.${group}`) : t(`prep.col.${by}`),
            })),
          ]}
        />
      </label>
      <dl
        className="hairline mb-1 grid grid-cols-2 gap-x-4 gap-y-2 rounded-md border bg-paper-hover p-3 text-[13px] sm:grid-cols-5"
        data-testid="prep-total"
      >
        <Figure label={t('prep.total', { n: formatNum(totals.people) })} value={formatKzt(Math.round(totals.amount))} note={t('prep.pcs', { n: qtyRu(totals.packs) })} />
        <Figure label={t('prep.cardPromo')} value={formatKzt(Math.round(totals.promoAmount))} note={t('prep.pcs', { n: qtyRu(totals.promoPacks) })} />
        <Figure label={t('prep.cardShownTotal')} value={formatNum(totals.shown)} />
        <Figure label={t('prep.cardAcceptedTotal')} value={formatNum(totals.accepted)} />
        <Figure label={t('prep.col.bonus')} value={formatKzt(totals.bonus)} />
      </dl>
      <ul className="divide-y divide-ink-100" data-testid="prep-list">
        {rows.map((row, i) => {
          const open = openId === row.id
          return (
            <li key={row.id || 'none'} className="py-3" data-testid={`prep-row-${row.id}`}>
              <button
                type="button"
                aria-expanded={group === 'seller' ? open : undefined}
                onClick={() => onOpen(row.id)}
                className="flex min-h-11 w-full items-start gap-2 text-left"
              >
                <span className="num w-6 shrink-0 pt-0.5 text-[12px] font-bold text-ink-400">{from + i}</span>
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="block text-[14px] font-extrabold text-ink-900">{row.name}</span>
                  <span className="block text-[12px] text-ink-500">{placeOf(row)}</span>
                  {row.people !== undefined && (
                    <span className="block text-[12px] text-ink-500">{t('prep.people', { n: formatNum(row.people) })}</span>
                  )}
                </span>
                <span className="shrink-0 pt-0.5 text-ink-500">
                  {open ? <IconChevDown size={18} /> : <IconChevRight size={18} />}
                </span>
              </button>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 pl-8 text-[13px] sm:grid-cols-5">
                {group === 'seller' && (
                  <Figure label={t('prep.cardActive')} value={t('prep.daysOf30', { n: formatNum(row.activeDays) })} />
                )}
                <Figure
                  label={t('prep.cardSold')}
                  value={t('prep.pcs', { n: qtyRu(row.packs) })}
                  note={formatKzt(row.amount)}
                />
                <Figure
                  label={t('prep.cardPromo')}
                  value={t('prep.pcs', { n: qtyRu(row.promoPacks) })}
                  note={formatKzt(Math.round(row.promoAmount))}
                />
                <Figure
                  label={t('prep.cardTips')}
                  value={t('prep.cardShown', { n: formatNum(row.shown) })}
                  note={t('prep.cardAccepted', { n: formatNum(row.accepted) })}
                  strong={row.accepted > 0}
                />
                <Figure label={t('prep.col.bonus')} value={formatKzt(row.bonus)} />
              </dl>
              {open && (
                <div className="mt-3 rounded-md bg-paper-hover">
                  <PharmacistEvents id={row.id} period={period} />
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
