// The sheets of the file on the page: what stands here is what Excel gets, cell for cell.

import { useMemo, useState } from 'react'
import { Button, TableScroll } from '@/ui'
import { IconChevDown } from '@/ui/icons'
import type { TrainingReportColumnDto, TrainingReportSheetDto } from '@/lib/api-types'
import { ariaSort, cycleSort, type ColumnSort } from '@/lib/tableSort'
import { formatNum } from '@/mocks/fixtures'

const PAGE = 50
type Cell = string | number | null

const isFigure = (column: TrainingReportColumnDto) => column.type === 'NUMBER' || column.type === 'PERCENT'

function text(value: Cell, column: TrainingReportColumnDto): string {
  if (value === null || value === '') return ''
  if (column.type === 'TIME')
    return new Date(String(value)).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })
  if (typeof value !== 'number') return value
  if (column.type === 'PERCENT')
    return `${(value * 100).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`
  return formatNum(value)
}

/** Empty cells stay at the end whichever way the column is sorted. */
function compare(a: Cell, b: Cell, dir: 'asc' | 'desc'): number {
  const emptyA = a === null || a === ''
  const emptyB = b === null || b === ''
  if (emptyA || emptyB) return Number(emptyA) - Number(emptyB)
  const order =
    typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'ru')
  return dir === 'asc' ? order : -order
}

export function ReportPreview({ sheets }: { sheets: TrainingReportSheetDto[] }) {
  const [picked, setPicked] = useState('')
  const sheet = sheets.find((item) => item.key === picked) ?? sheets[0]
  if (!sheet) return null
  return (
    <div className="card min-w-0 p-3 sm:p-5" data-testid="report-preview">
      <h3 className="text-[15px] font-bold text-ink-900">Так будет в файле</h3>
      <div
        className="scrollbar-thin hairline mt-2 flex gap-5 overflow-x-auto border-b"
        role="group"
        aria-label="Листы файла"
      >
        {sheets.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={item.key === sheet.key}
            className={`tab flex-none whitespace-nowrap ${item.key === sheet.key ? 'active' : ''}`}
            onClick={() => setPicked(item.key)}
          >
            {item.name}
            {item.key !== 'summary' && (
              <span className="num ml-1.5 text-ink-500">{formatNum(item.rows.length)}</span>
            )}
          </button>
        ))}
      </div>
      {/* Another sheet or other columns start from the sheet's own order and its first rows. */}
      <SheetTable key={`${sheet.key}|${sheet.columns.map((c) => c.key).join()}`} sheet={sheet} />
    </div>
  )
}

function SheetTable({ sheet }: { sheet: TrainingReportSheetDto }) {
  const [sort, setSort] = useState<ColumnSort<string> | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const rows = useMemo(() => {
    const index = sort ? sheet.columns.findIndex((column) => column.key === sort.by) : -1
    if (!sort || index < 0) return sheet.rows
    return [...sheet.rows].sort((a, b) => compare(a[index], b[index], sort.dir))
  }, [sheet, sort])
  if (!sheet.rows.length)
    return <p className="py-6 text-center text-[13px] text-ink-500">Таких фармацевтов нет: смените период или отбор</p>
  const plain = sheet.key === 'summary'
  return (
    <>
      <TableScroll label={sheet.name}>
        <table className="w-full text-[13px]">
          <thead className="hairline border-b">
            <tr className="text-left text-[12px] text-ink-500">
              {sheet.columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={plain ? undefined : ariaSort(sort, column.key)}
                  className={`whitespace-nowrap px-2 py-2 align-bottom ${isFigure(column) ? 'text-right' : ''}`}
                >
                  {plain ? (
                    column.label
                  ) : (
                    <button
                      type="button"
                      className={`font-bold hover:text-ink-900 ${sort?.by === column.key ? 'text-ink-900' : ''}`}
                      onClick={() => setSort(cycleSort(sort, column.key, column.type === 'TEXT' ? 'asc' : 'desc'))}
                    >
                      {sort?.by === column.key && (
                        <IconChevDown size={12} className={`mr-0.5 inline ${sort.dir === 'desc' ? '' : 'rotate-180'}`} />
                      )}
                      {column.label}
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {sheet.total && (
              <tr className="bg-paper-hover font-extrabold text-ink-900">
                {sheet.columns.map((column, i) => (
                  <td key={column.key} className={`px-2 py-2 ${isFigure(column) ? 'num text-right' : ''}`}>
                    {text(sheet.total![i], column)}
                  </td>
                ))}
              </tr>
            )}
            {rows.slice(0, limit).map((row, index) => (
              <tr key={index} className="hover:bg-paper-hover">
                {sheet.columns.map((column, i) => (
                  <td
                    key={column.key}
                    className={`px-2 py-2 align-top text-ink-900 ${
                      isFigure(column) || column.type === 'TIME' ? 'num whitespace-nowrap' : ''
                    } ${isFigure(column) ? 'text-right' : ''} ${column.key === 'pharmacy' ? 'min-w-[220px]' : ''} ${
                      column.key === 'id' ? 'whitespace-nowrap text-[12px]' : ''
                    }`}
                  >
                    {column.type === 'LINK' && row[i] ? (
                      <a className="font-semibold underline" href={String(row[i])} target="_blank" rel="noreferrer">
                        Открыть
                      </a>
                    ) : (
                      text(row[i], column)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
      {rows.length > limit && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-[12.5px] text-ink-500">
          <Button size="sm" variant="outline" onClick={() => setLimit((current) => current + 200)}>
            Показать ещё
          </Button>
          Показаны {formatNum(limit)} из {formatNum(rows.length)}, в файле будут все
        </div>
      )}
    </>
  )
}
