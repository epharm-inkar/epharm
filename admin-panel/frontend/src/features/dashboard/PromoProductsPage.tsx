// «Отчёт по промо-товарам» (Sasha, 05.12.2026): «какие промо товары хорошо идут, какие нет; внутри чтобы при нажатии
// раскрывался список, какие замены и допродажи по этому промотовару есть, и другие графики по промотоварам и
// эффективности». A tab next to «Отчёт по фармацевтам», the same period in the address.

import { useEffect, useRef, useState } from 'react'
import { Button, Empty, IconButton, Input, PageHeader } from '@/ui'
import { IconChevLeft, IconChevRight, IconPromo } from '@/ui/icons'
import { describeError } from '@/lib/describeError'
import { usePromoProductsReport } from '@/lib/queries/dashboard'
import { useT } from '@/i18n'
import { formatNum } from '@/mocks/fixtures'
import { PeriodBar } from './PeriodBar'
import { ruDay, useAnalyticsPeriod } from './analyticsPeriod'
import { PromoLeaders } from './PromoLeaders'
import { PromoProductsTable } from './PromoProductsTable'
import { promoTotals, searchPromo, sortPromo, type PromoSort } from './promoProductsReport'

const PAGE_SIZE = 25

export default function PromoProductsPage() {
  const t = useT()
  const { period, today, setPeriod } = useAnalyticsPeriod()
  const query = usePromoProductsReport(period)
  const [sort, setSort] = useState<PromoSort>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [openId, setOpenId] = useState<string | null>(null)
  // A product picked in the lists above: its row opens and comes into view once rendered.
  const scrollTo = useRef<string | null>(null)
  const data = query.data

  useEffect(() => {
    const id = scrollTo.current
    if (!id) return
    scrollTo.current = null
    document.getElementById(`pp-row-${id}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  }, [openId, page])

  const head = (
    <>
      <PageHeader title={t('pp.title')} subtitle={t('pp.subtitle')} />
      <PeriodBar period={period} today={today} onChange={setPeriod} />
    </>
  )

  if (!data) {
    return (
      <div className="flex flex-col gap-5">
        {head}
        <div role={query.isError ? 'alert' : 'status'}>
          <Empty
            title={query.isError ? t('prep.errTitle') : t('prep.loading')}
            body={query.isError ? describeError(query.error) : undefined}
            icon={<IconPromo size={26} />}
            action={
              query.isError ? (
                <Button onClick={() => query.refetch()} disabled={query.isFetching}>
                  {t('common.retry')}
                </Button>
              ) : undefined
            }
          />
        </div>
      </div>
    )
  }

  const comparable = data.prevMissingDays === 0
  const sorted = sortPromo(data.rows, sort)
  const rows = searchPromo(sorted, search)
  const totals = promoTotals(rows)
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE)
  const goTo = (next: number) => {
    setPage(next)
    setOpenId(null)
  }
  const pick = (id: string) => {
    setSearch('')
    const index = Math.max(0, sorted.findIndex((row) => row.id === id))
    setPage(Math.floor(index / PAGE_SIZE))
    setOpenId(id)
    scrollTo.current = id
  }

  return (
    <div className="flex flex-col gap-5" data-testid="pp">
      {head}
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
      {data.missingDays > 0 && (
        <p
          role="status"
          className="hairline rounded-md border bg-accent-warning/10 px-4 py-2 text-[12px] font-semibold text-ink-700"
          data-testid="pp-missing"
        >
          {t('prep.missing', { n: formatNum(data.missingDays) })}
        </p>
      )}

      {data.rows.length === 0 ? (
        <Empty title={t('pp.noPromos')} icon={<IconPromo size={22} />} />
      ) : (
        <>
          <PromoLeaders rows={data.rows} comparable={comparable} onPick={pick} />

          <section className="card min-w-0 p-4 sm:p-5" aria-label={t('pp.tableTitle')}>
            <h3 className="mb-1 text-[15px] font-bold text-ink-900">{t('pp.tableTitle')}</h3>
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="min-w-0 flex-1 basis-[320px] text-[13px] leading-5 text-ink-700" data-testid="pp-how">
                {t('pp.how')}
              </p>
              <div className="w-full sm:w-[280px]">
                <Input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    goTo(0)
                  }}
                  placeholder={t('pp.search')}
                  aria-label={t('pp.search')}
                  data-testid="pp-search"
                />
              </div>
            </div>
            {visible.length === 0 ? (
              <Empty title={t('pp.empty')} icon={<IconPromo size={22} />} />
            ) : (
              <div className={query.isFetching ? 'opacity-70' : ''}>
                <PromoProductsTable
                  rows={visible}
                  totals={totals}
                  from={current * PAGE_SIZE + 1}
                  sort={sort}
                  onSort={(next) => {
                    setSort(next)
                    goTo(0)
                  }}
                  comparable={comparable}
                  openId={openId}
                  onOpen={(id) => setOpenId(openId === id ? null : id)}
                />
                <nav
                  className="hairline mt-1 flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                  aria-label={t('subst.pages')}
                >
                  <span className="text-[12px] text-ink-500" data-testid="pp-count">
                    {t('pp.count', { n: formatNum(rows.length), z: formatNum(totals.unsold) })}
                  </span>
                  {pages > 1 && (
                    <span className="flex items-center gap-2">
                      <IconButton
                        tip={t('recan.prev')}
                        aria-label={t('recan.prev')}
                        disabled={current === 0}
                        onClick={() => goTo(current - 1)}
                      >
                        <IconChevLeft size={16} />
                      </IconButton>
                      <span className="num text-[12px] text-ink-500">
                        {t('recan.page', { page: current + 1, total: pages })}
                      </span>
                      <IconButton
                        tip={t('recan.next')}
                        aria-label={t('recan.next')}
                        disabled={current + 1 >= pages}
                        onClick={() => goTo(current + 1)}
                      >
                        <IconChevRight size={16} />
                      </IconButton>
                    </span>
                  )}
                </nav>
              </div>
            )}
          </section>
        </>
      )}

      <ul className="flex flex-col gap-1.5 text-[12px] leading-5 text-ink-500" data-testid="pp-rules">
        <li>{t('pp.ruleSales')}</li>
        <li>
          {comparable
            ? t('pp.ruleTrend', { from: ruDay(data.prevFrom), to: ruDay(data.prevTo) })
            : t('pp.ruleTrendMissing', { from: ruDay(data.prevFrom), to: ruDay(data.prevTo) })}
        </li>
        <li>{t('pp.ruleTips')}</li>
      </ul>
    </div>
  )
}
