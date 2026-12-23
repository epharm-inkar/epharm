// The list part of «Эффективность продаж», as «Замены по подсказкам» (Sasha, 14.12.2026: «отчёт как на картинке, только
// не завязан на подсказку»): pharmacists, pharmacies, cities or divisions; a place opens into the next level.

import { useState } from 'react'
import { Empty, IconButton, Input } from '@/ui'
import { IconChevLeft, IconChevRight, IconClose, IconPharmacist } from '@/ui/icons'
import { useT } from '@/i18n'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import type { SalesReportDto } from '@/lib/api-types'
import { DIMENSIONS } from './substitutionGroups'
import { SalesReportTable } from './SalesReportTable'
import { usePlaceTitle } from './placeTitle'
import {
  NEXT_DIMENSION,
  groupSales,
  placeName,
  salesTotals,
  sortSales,
  type Dimension,
  type PlaceFilter,
  type SalesSort,
} from './salesReport'

const PAGE_SIZE = 25

export function SalesList({ data, fetching }: { data: SalesReportDto; fetching: boolean }) {
  const t = useT()
  const titleOf = usePlaceTitle()
  const [by, setBy] = useState<Dimension>('seller')
  const [places, setPlaces] = useState<PlaceFilter[]>([])
  const [sort, setSort] = useState<SalesSort>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)

  const needle = search.trim().toLowerCase()
  const totals = salesTotals(data, places)
  const rows = sortSales(
    groupSales(data, by, places).map((row) => ({ ...row, title: titleOf(by, row.name) })),
    sort,
  ).filter((row) => !needle || `${row.title} ${row.sub}`.toLowerCase().includes(needle))
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)

  const show = (next: Dimension, filters: PlaceFilter[]) => {
    setBy(next)
    setPlaces(filters)
    setSearch('')
    setPage(0)
  }
  const open = (id: string) => {
    if (by !== 'seller') show(NEXT_DIMENSION[by], [...places.filter((p) => p.place !== by), { place: by, id }])
  }

  return (
    <section className="card min-w-0 p-4 sm:p-5" aria-label={t('sales.listTitle')} data-testid="sales-list">
      <h2 className="mb-3 text-[16px] font-extrabold text-ink-900">{t('sales.listTitle')}</h2>
      {/* Five words do not fit one phone line, and a clipped one would hide the managers: three in a row there. */}
      <div
        className="hairline mb-3 grid grid-cols-3 gap-1 rounded-md border bg-paper-hover p-1 sm:inline-grid sm:grid-cols-5"
        role="group"
        aria-label={t('subst.byAria')}
        data-testid="sales-by"
      >
        {DIMENSIONS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={by === value}
            onClick={() => show(value, places)}
            className={`h-9 rounded px-1 text-[13px] sm:px-4 font-bold transition-colors ${
              by === value ? 'bg-paper-card text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-900'
            }`}
          >
            {t(`subst.by.${value}`)}
          </button>
        ))}
      </div>
      {places.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2" data-testid="sales-places">
          {places.map((place) => {
            const title = titleOf(place.place, placeName(data, place))
            return (
              <button
                key={place.place}
                type="button"
                onClick={() => show(place.place, places.filter((p) => p !== place))}
                aria-label={t('subst.clear', { v: title })}
                title={t('subst.clear', { v: title })}
                className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-md bg-brand-green-100 px-3 py-1 text-left text-[13px] font-bold text-brand-green-700"
              >
                <span className="min-w-0 break-words">{title}</span>
                <IconClose size={14} className="shrink-0" />
              </button>
            )
          })}
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-[300px] text-[12px] leading-5 text-ink-500">{t('sales.listHow')}</p>
        <div className="w-full sm:w-[260px]">
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(0)
            }}
            placeholder={t('subst.search')}
            aria-label={t('subst.search')}
            data-testid="sales-search"
          />
        </div>
      </div>
      {visible.length === 0 ? (
        <Empty title={t('subst.empty')} icon={<IconPharmacist size={22} />} />
      ) : (
        <div className={fetching ? 'opacity-70' : ''}>
          <SalesReportTable
            by={by}
            rows={visible}
            totals={totals}
            from={current * PAGE_SIZE + 1}
            sort={sort}
            onSort={(next) => {
              setSort(next)
              setPage(0)
            }}
            onOpen={open}
          />
          <nav
            className="hairline mt-1 flex flex-wrap items-center justify-between gap-2 border-t pt-3"
            aria-label={t('subst.pages')}
          >
            <span className="text-[12px] text-ink-500" data-testid="sales-count">
              {t('sales.count', { n: formatNum(rows.length) })}
            </span>
            {pages > 1 && (
              <span className="flex items-center gap-2">
                <IconButton
                  tip={t('recan.prev')}
                  aria-label={t('recan.prev')}
                  disabled={current === 0}
                  onClick={() => setPage(current - 1)}
                >
                  <IconChevLeft size={16} />
                </IconButton>
                <span className="num text-[12px] text-ink-500" data-testid="sales-page">
                  {t('recan.page', { page: current + 1, total: pages })}
                </span>
                <IconButton
                  tip={t('recan.next')}
                  aria-label={t('recan.next')}
                  disabled={current + 1 >= pages}
                  onClick={() => setPage(current + 1)}
                >
                  <IconChevRight size={16} />
                </IconButton>
              </span>
            )}
          </nav>
        </div>
      )}
      {by === 'seller' && totals.unknownAmount > 0 && (
        <p className="mt-3 text-[12px] text-ink-500" data-testid="sales-unknown">
          {t('sales.unknown', { v: formatKzt(totals.unknownAmount) })}
        </p>
      )}
    </section>
  )
}
