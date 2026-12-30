import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Button, SearchInput } from '@/ui'
import { formatNum } from '@/mocks/fixtures'
import { ariaSort, cycleSort, type ColumnSort } from '@/lib/tableSort'
import { percent, share } from './figures'
import type { PartnerPlace, PartnerReport } from './partner-api'

const FIRST_ROWS = 10

type Column = 'name' | 'assigned' | 'started' | 'passed' | 'share'
type View = 'cities' | 'pharmacies'

const valueOf = (place: PartnerPlace, by: Exclude<Column, 'name'>) =>
  by === 'share' ? share(place.counts.passed, place.counts.assigned) : place.counts[by]

function sorted(places: PartnerPlace[], sort: ColumnSort<Column> | null): PartnerPlace[] {
  if (!sort) return places
  const { by, dir } = sort
  const order = (a: PartnerPlace, b: PartnerPlace) =>
    by === 'name' ? a.name.localeCompare(b.name, 'ru') : valueOf(a, by) - valueOf(b, by)
  return [...places].sort((a, b) => (dir === 'asc' ? order(a, b) : order(b, a)))
}

/** Where the course is passed: cities or pharmacies, from the most passed. */
export function PlacesTable({ report }: { report: PartnerReport }) {
  const [view, setView] = useState<View>('cities')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<ColumnSort<Column> | null>(null)
  const [all, setAll] = useState(false)
  const places = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const found = report[view].filter((place) => `${place.name} ${place.city}`.toLowerCase().includes(needle))
    return sorted(found, sort)
  }, [report, view, query, sort])
  const rows = all ? places : places.slice(0, FIRST_ROWS)

  const head = (by: Column, label: string, className = '') => (
    <th className={`px-2 py-2 font-semibold ${className}`} aria-sort={ariaSort(sort, by)}>
      <button
        type="button"
        className="inline-flex min-h-8 items-center gap-1 hover:text-ink-900"
        onClick={() => setSort((current) => cycleSort(current, by, by === 'name' ? 'asc' : 'desc'))}
      >
        {label}
        {sort?.by === by && (sort.dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
      </button>
    </th>
  )

  return (
    <section className="card p-4 sm:p-5" aria-labelledby="partner-places">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="partner-places" className="text-[16px] font-bold text-ink-900">
          Где проходят
        </h2>
        <div className="flex gap-1 rounded-lg bg-paper-input p-1" role="group" aria-label="Разрез">
          {(['cities', 'pharmacies'] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={view === item}
              className={`min-h-9 rounded-md px-3 text-[13px] font-semibold ${view === item ? 'bg-paper-card text-ink-900 shadow-card' : 'text-ink-500 hover:text-ink-800'}`}
              onClick={() => {
                setView(item)
                setAll(false)
              }}
            >
              {item === 'cities' ? 'Города' : 'Аптеки'} <span className="num text-ink-500">{formatNum(report[item].length)}</span>
            </button>
          ))}
        </div>
      </div>
      {report[view].length > FIRST_ROWS && (
        <SearchInput
          className="mt-3"
          value={query}
          onChange={setQuery}
          placeholder={view === 'cities' ? 'Найти город' : 'Найти аптеку или город'}
        />
      )}
      {places.length === 0 ? (
        <p className="py-10 text-center text-[13px] text-ink-500">
          {query ? 'Ничего не нашлось, проверьте написание' : 'Курс пока никому не назначен'}
        </p>
      ) : (
        <table className="mt-2 w-full table-fixed text-left text-[13px]">
          <thead className="text-[12px] text-ink-500">
            <tr>
              {head('name', view === 'cities' ? 'Город' : 'Аптека', 'w-[42%] pl-0 sm:w-[44%]')}
              {head('assigned', 'Назначен', 'hidden text-right sm:table-cell')}
              {head('started', 'Начали', 'hidden text-right sm:table-cell')}
              {head('passed', 'Прошли', 'text-right')}
              {head('share', 'Доля', 'pr-0 text-right')}
            </tr>
          </thead>
          <tbody>
            {rows.map((place, index) => (
              <tr key={`${place.name}|${place.city}|${index}`} className="border-t border-ink-100">
                <td className="break-words py-2.5 pr-2 font-semibold text-ink-900">
                  {place.name}
                  {view === 'pharmacies' && (
                    <span className="block text-[12px] font-medium text-ink-500">{place.city}</span>
                  )}
                </td>
                <td className="num hidden px-2 text-right sm:table-cell">{formatNum(place.counts.assigned)}</td>
                <td className="num hidden px-2 text-right sm:table-cell">{formatNum(place.counts.started)}</td>
                <td className="num whitespace-nowrap px-2 text-right">
                  {formatNum(place.counts.passed)}
                  <span className="text-ink-500 sm:hidden"> из {formatNum(place.counts.assigned)}</span>
                </td>
                <td className="num text-right font-bold text-ink-900">
                  {percent(place.counts.passed, place.counts.assigned)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {places.length > FIRST_ROWS && (
        <Button className="mt-3" size="sm" variant="outline" onClick={() => setAll((current) => !current)}>
          {all ? 'Свернуть' : `Показать все ${formatNum(places.length)}`}
        </Button>
      )}
    </section>
  )
}
