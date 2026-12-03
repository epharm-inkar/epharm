// «Замены по подсказкам»: who made how many substitutions and who uses the tips best (owner, 03.12.2026), by pharmacist,
// pharmacy, city or division. The numbers come for the page period; the list is added up, sorted and paged in the browser.

import { useState } from 'react'
import { Button, Empty, IconButton, Input, Metric } from '@/ui'
import { IconBox, IconCheck, IconChevLeft, IconChevRight, IconClose, IconEye, IconPharmacist } from '@/ui/icons'
import { describeError } from '@/lib/describeError'
import { useSubstitutionSellers, type PeriodParams } from '@/lib/queries/dashboard'
import { useT } from '@/i18n'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import { percentRu } from './pharmacistUsage'
import {
  DIMENSIONS,
  NEXT_DIMENSION,
  filterName,
  groupRows,
  totals,
  type Dimension,
  type PlaceFilter,
} from './substitutionGroups'
import { SELLER_SORTS, share, sortSellers, type SellerSort } from './substitutionSellers.sort'
import { SubstitutionTable } from './SubstitutionTable'

const PAGE_SIZE = 20

const shareRu = (row: { done: number; shown: number }) => percentRu(Math.round(share(row) * 1000) / 10)

/** The name of a row or of the chosen place: an unknown city or division gets a name too. */
function usePlaceTitle() {
  const t = useT()
  return (by: Dimension, name: string) => {
    if (by === 'division') return name ? t('subst.division', { n: name }) : t('subst.noDivision')
    if (by === 'city') return name || t('subst.noCity')
    return name
  }
}

export function SubstitutionSellers({ period }: { period: PeriodParams }) {
  const t = useT()
  const query = useSubstitutionSellers(period)
  const titleOf = usePlaceTitle()
  const [by, setBy] = useState<Dimension>('seller')
  const [places, setPlaces] = useState<PlaceFilter[]>([])
  const [sort, setSort] = useState<SellerSort>('done')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const data = query.data

  const heading = (
    <div className="mt-2">
      <h2 className="text-[18px] font-extrabold text-ink-900">{t('subst.title')}</h2>
      <p className="text-[13px] text-ink-500">{t('subst.subtitle')}</p>
    </div>
  )

  if (!data) {
    return (
      <section className="flex flex-col gap-4" data-testid="an-subst">
        {heading}
        <div role={query.isError ? 'alert' : 'status'}>
          <Empty
            title={query.isError ? t('subst.errTitle') : t('subst.loading')}
            body={query.isError ? describeError(query.error) : undefined}
            icon={<IconPharmacist size={26} />}
            action={
              query.isError ? (
                <Button onClick={() => query.refetch()} disabled={query.isFetching}>
                  {t('common.retry')}
                </Button>
              ) : undefined
            }
          />
        </div>
      </section>
    )
  }

  const needle = search.trim().toLowerCase()
  const sum = totals(data, places)
  const rows = sortSellers(
    groupRows(data, by, places).map((row) => ({ ...row, title: titleOf(by, row.name) })),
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
    <section className="flex flex-col gap-4" data-testid="an-subst">
      {heading}
      {query.isError && (
        <div
          role="alert"
          className="hairline flex items-center gap-3 rounded-md border bg-accent-warning/10 px-4 py-2 text-[12px] font-semibold text-ink-700"
        >
          <span>{t('common.staleWarn', { e: describeError(query.error) })}</span>
          <Button size="sm" variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>
            {t('common.retry')}
          </Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" data-testid="an-subst-kpis">
        <Metric
          label={t('subst.mShown')}
          value={formatNum(sum.shown)}
          accent="ink"
          icon={<IconEye size={16} />}
          help={t('subst.hShown')}
        />
        <Metric
          label={t('subst.mDone')}
          value={formatNum(sum.done)}
          sub={t('subst.mDoneSub', { v: shareRu(sum) })}
          accent="green"
          icon={<IconCheck size={16} />}
          help={t('subst.hDone')}
        />
        <Metric
          label={t('subst.mSellers')}
          value={formatNum(sum.sellersDone)}
          sub={t('subst.mSellersSub', { n: formatNum(sum.sellers) })}
          accent="ink"
          icon={<IconPharmacist size={16} />}
          help={t('subst.hSellers')}
        />
        <Metric
          label={t('subst.mAmount')}
          value={formatKzt(sum.amount)}
          accent="amber"
          icon={<IconBox size={16} />}
          help={t('subst.hAmount')}
        />
      </div>
      <div className="card min-w-0 p-4 sm:p-5">
        {/* Four words do not fit one phone line, and a clipped one would hide the divisions: two by two there. */}
        <div
          className="hairline mb-3 grid grid-cols-2 gap-1 rounded-md border bg-paper-hover p-1 sm:inline-grid sm:grid-cols-4"
          data-testid="an-subst-by"
          role="group"
          aria-label={t('subst.byAria')}
        >
          {DIMENSIONS.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={by === value}
              onClick={() => show(value, places)}
              className={`h-9 rounded px-4 text-[13px] font-bold transition-colors ${
                by === value ? 'bg-paper-card text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-900'
              }`}
            >
              {t(`subst.by.${value}`)}
            </button>
          ))}
        </div>
        {places.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2" data-testid="an-subst-places">
            {places.map((place) => {
              const title = titleOf(place.place, filterName(data, place))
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
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div
            className="scrollbar-thin -mx-1 flex w-full gap-1.5 overflow-x-auto px-1 sm:mx-0 sm:w-auto sm:px-0"
            role="group"
            aria-label={t('subst.sortAria')}
          >
            {SELLER_SORTS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={sort === id}
                data-testid={`an-subst-sort-${id}`}
                onClick={() => {
                  setSort(id)
                  setPage(0)
                }}
                className={`h-9 shrink-0 whitespace-nowrap rounded-md border px-3 text-[13px] font-bold transition-colors ${
                  sort === id
                    ? 'border-ink-900 bg-ink-900 text-white'
                    : 'hairline bg-paper-card text-ink-700 hover:bg-paper-hover'
                }`}
              >
                {t(`subst.sort.${id}`)}
              </button>
            ))}
          </div>
          <div className="w-full sm:ml-auto sm:w-[260px]">
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
              }}
              placeholder={t('subst.search')}
              aria-label={t('subst.search')}
              data-testid="an-subst-search"
            />
          </div>
        </div>
        {visible.length === 0 ? (
          <Empty
            title={t(sort === 'share' && !needle ? 'subst.emptyShare' : 'subst.empty')}
            icon={<IconPharmacist size={22} />}
          />
        ) : (
          <div className={query.isFetching ? 'opacity-70' : ''}>
            <SubstitutionTable by={by} rows={visible} from={current * PAGE_SIZE + 1} onOpen={open} />
            {pages > 1 && (
              <nav
                className="hairline mt-1 flex items-center justify-end gap-2 border-t pt-3"
                aria-label={t('subst.pages')}
              >
                <IconButton
                  tip={t('recan.prev')}
                  aria-label={t('recan.prev')}
                  disabled={current === 0}
                  onClick={() => setPage(current - 1)}
                >
                  <IconChevLeft size={16} />
                </IconButton>
                <span className="num text-[12px] text-ink-500" data-testid="an-subst-page">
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
              </nav>
            )}
          </div>
        )}
      </div>
      <p className="text-[12px] text-ink-500" data-testid="an-subst-rule">
        {t('subst.rule')}{' '}
        {sum.unknownShown > 0
          ? t('subst.unknown', { n: formatNum(sum.unknownShown), d: formatNum(sum.unknownDone) })
          : ''}
      </p>
    </section>
  )
}
