// «Замены по фармацевтам»: who made how many substitutions and who uses the tips best (owner, 03.12.2026). The numbers
// come for the page period; the list is sorted and paged in the browser (under a thousand pharmacists).

import { useState } from 'react'
import { Button, Empty, IconButton, Input, Metric } from '@/ui'
import { IconBox, IconCheck, IconChevLeft, IconChevRight, IconEye, IconPharmacist } from '@/ui/icons'
import { describeError } from '@/lib/describeError'
import { useSubstitutionSellers, type PeriodParams } from '@/lib/queries/dashboard'
import { useT } from '@/i18n'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import { percentRu } from './pharmacistUsage'
import { SELLER_SORTS, share, sortSellers, type SellerSort } from './substitutionSellers.sort'

const PAGE_SIZE = 20

const shareRu = (row: { done: number; shown: number }) => percentRu(Math.round(share(row) * 1000) / 10)

export function SubstitutionSellers({ period }: { period: PeriodParams }) {
  const t = useT()
  const query = useSubstitutionSellers(period)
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
  const rows = sortSellers(data.rows, sort).filter(
    (row) => !needle || `${row.name} ${row.pharmacy} ${row.city}`.toLowerCase().includes(needle),
  )
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
  const sellersWithDone = data.rows.filter((row) => row.done > 0).length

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
          value={formatNum(data.shown)}
          accent="ink"
          icon={<IconEye size={16} />}
          help={t('subst.hShown')}
        />
        <Metric
          label={t('subst.mDone')}
          value={formatNum(data.done)}
          sub={t('subst.mDoneSub', { v: shareRu(data) })}
          accent="green"
          icon={<IconCheck size={16} />}
          help={t('subst.hDone')}
        />
        <Metric
          label={t('subst.mSellers')}
          value={formatNum(sellersWithDone)}
          sub={t('subst.mSellersSub', { n: formatNum(data.rows.length) })}
          accent="ink"
          icon={<IconPharmacist size={16} />}
          help={t('subst.hSellers')}
        />
        <Metric
          label={t('subst.mAmount')}
          value={formatKzt(data.amount)}
          accent="amber"
          icon={<IconBox size={16} />}
          help={t('subst.hAmount')}
        />
      </div>
      <div className="card min-w-0 p-4 sm:p-5">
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
            <table className="w-full text-[13px]" data-testid="an-subst-table">
              <thead className="hairline border-b">
                <tr className="text-left text-[11px] font-bold text-ink-500 sm:uppercase sm:tracking-[0.06em]">
                  <th className="w-8 py-2.5 pr-2">№</th>
                  <th className="py-2.5 pr-3">{t('subst.colSeller')}</th>
                  <th className="hidden py-2.5 pr-3 md:table-cell">{t('subst.colPharmacy')}</th>
                  <th className="py-2.5 pr-3 text-right">{t('subst.colShown')}</th>
                  <th className="py-2.5 pr-3 text-right">{t('subst.colDone')}</th>
                  <th className="py-2.5 text-right sm:pr-3">{t('subst.colShare')}</th>
                  <th className="hidden py-2.5 text-right sm:table-cell">{t('subst.colAmount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {visible.map((row, i) => (
                  <tr key={row.id} className="hover:bg-paper-hover" data-testid={`an-subst-row-${row.id}`}>
                    <td className="num py-2.5 pr-2 align-top text-[12px] font-bold text-ink-400">
                      {current * PAGE_SIZE + i + 1}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="break-words font-extrabold text-ink-900">{row.name}</div>
                      <div className="text-[11px] text-ink-500 md:hidden">{row.pharmacy}</div>
                    </td>
                    <td className="hidden py-2.5 pr-3 text-ink-600 md:table-cell">{row.pharmacy}</td>
                    <td className="num py-2.5 pr-3 text-right text-ink-600">{formatNum(row.shown)}</td>
                    <td className="num py-2.5 pr-3 text-right font-extrabold text-brand-green-700">
                      {formatNum(row.done)}
                    </td>
                    <td className="num py-2.5 text-right font-bold text-ink-900 sm:pr-3">{shareRu(row)}</td>
                    <td className="num hidden whitespace-nowrap py-2.5 text-right text-ink-600 sm:table-cell">
                      {formatKzt(row.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
        {data.unknownShown > 0
          ? t('subst.unknown', { n: formatNum(data.unknownShown), d: formatNum(data.unknownDone) })
          : ''}
      </p>
    </section>
  )
}
