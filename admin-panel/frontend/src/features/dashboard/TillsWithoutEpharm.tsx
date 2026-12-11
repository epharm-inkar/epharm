// «Кассы без ePharm»: tills that sold in Standard-N on the last finished day while ePharm got none of their receipts
// (owner 11.12.2026: «их надо начинать учитывать и указывать их тогда в админке, чтобы покрытие было честным»).
// Folded by default; the server lists the busiest first, a click on a heading sorts (1st, 2nd turns, 3rd switches off).

import { useMemo, useState } from 'react'
import type { StandardNTillGapDto } from '@/lib/api-types'
import { useStandardNTills } from '@/lib/queries/dashboard'
import { ariaSort, cycleSort, type ColumnSort } from '@/lib/tableSort'
import { describeError } from '@/lib/describeError'
import { useT } from '@/i18n'
import { formatNum } from '@/mocks/fixtures'

type SortKey = 'pharmacy' | 'city' | 'receipts' | 'other'

const FIRST: Record<SortKey, 'asc' | 'desc'> = { pharmacy: 'asc', city: 'asc', receipts: 'desc', other: 'desc' }

const ruDate = (iso: string) => iso.split('-').reverse().join('.')

function sortGaps(
  rows: StandardNTillGapDto[],
  sort: ColumnSort<SortKey> | null,
  name: (row: StandardNTillGapDto) => string,
): StandardNTillGapDto[] {
  if (!sort) return rows
  const sign = sort.dir === 'asc' ? 1 : -1
  const value = (row: StandardNTillGapDto): string | number => {
    if (sort.by === 'pharmacy') return name(row)
    if (sort.by === 'city') return row.city ?? ''
    if (sort.by === 'receipts') return row.receipts
    return row.otherTillCovered ? 1 : 0
  }
  return [...rows].sort((a, b) => {
    const x = value(a)
    const y = value(b)
    const diff = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'ru')
    return diff * sign
  })
}

export function TillsWithoutEpharm() {
  const t = useT()
  const query = useStandardNTills()
  const [sort, setSort] = useState<ColumnSort<SortKey> | null>(null)
  const data = query.data
  const name = (row: StandardNTillGapDto) => row.pharmacy ?? t('tills.gapNoCard', { id: String(row.profileId) })
  const rows = useMemo(
    () => sortGaps(data?.without ?? [], sort, name),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, sort, t],
  )

  if (query.isError && !data) {
    return (
      <p role="alert" className="card p-4 text-[13px] text-ink-700" data-testid="an-tills-gaps-error">
        {t('tills.gapError')}: {describeError(query.error)}
      </p>
    )
  }
  if (!data?.day) return null
  const date = ruDate(data.day)
  if (rows.length === 0) {
    return (
      <p className="card p-4 text-[13px] text-ink-700" data-testid="an-tills-gaps-none">
        {t('tills.gapNone', { date })}
      </p>
    )
  }

  const heading = (by: SortKey, label: string, className = '') => (
    <th
      scope="col"
      aria-sort={ariaSort(sort, by)}
      className={`px-3 py-2 text-left text-[12px] font-semibold text-ink-500 ${className}`}
    >
      <button
        type="button"
        className="inline-flex min-h-[32px] items-center gap-1 hover:text-ink-900"
        onClick={() => setSort(cycleSort(sort, by, FIRST[by]))}
      >
        {label}
        <span aria-hidden="true">{sort?.by === by ? (sort.dir === 'asc' ? '↑' : '↓') : ''}</span>
      </button>
    </th>
  )

  return (
    <details className="card min-w-0 p-4 sm:p-5" data-testid="an-tills-gaps">
      <summary className="cursor-pointer text-[15px] font-bold text-ink-900">
        {t('tills.gapTitle', { date, n: formatNum(rows.length) })}
      </summary>
      <p className="mt-2 text-[12px] text-ink-500">{t('tills.gapHint')}</p>
      <table className="mt-3 w-full table-fixed border-collapse text-[13px]">
        <thead>
          <tr className="hairline border-b">
            {heading('pharmacy', t('tills.gapPharmacy'), 'w-auto')}
            {heading('city', t('tills.gapCity'), 'hidden w-[18%] sm:table-cell')}
            <th scope="col" className="hidden w-[12%] px-3 py-2 text-left text-[12px] font-semibold text-ink-500 sm:table-cell">
              {t('tills.gapTill')}
            </th>
            {heading('receipts', t('tills.gapReceipts'), 'w-[84px] sm:w-[12%]')}
            {heading('other', t('tills.gapOther'), 'hidden w-[18%] md:table-cell')}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.profileId}-${row.wsId}`} className="hairline border-b last:border-b-0">
              <td className="break-words px-3 py-2 text-ink-900">
                {name(row)}
                <span className="block text-[12px] text-ink-500 sm:hidden">
                  {[row.city, t('tills.gapTillNo', { ws: String(row.wsId) })].filter(Boolean).join(' · ')}
                </span>
              </td>
              <td className="hidden px-3 py-2 text-ink-700 sm:table-cell">{row.city ?? ''}</td>
              <td className="hidden px-3 py-2 text-ink-700 sm:table-cell">
                {t('tills.gapTillNo', { ws: String(row.wsId) })}
              </td>
              <td className="px-3 py-2 font-semibold tabular-nums text-ink-900">{formatNum(row.receipts)}</td>
              <td className="hidden px-3 py-2 text-ink-700 md:table-cell">
                {row.otherTillCovered ? t('tills.gapOtherYes') : t('tills.gapOtherNo')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}
