// Behind a row of «Отчёт по фармацевтам»: each tip the till showed and each receipt of the period, the newest first.

import { useState } from 'react'
import { Button, IconButton } from '@/ui'
import { IconChevLeft, IconChevRight } from '@/ui/icons'
import { describeError } from '@/lib/describeError'
import { usePharmacistEvents, type PeriodParams } from '@/lib/queries/dashboard'
import { useT } from '@/i18n'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import type { PharmacistEventDto, PharmacistEventKind } from '@/lib/api-types'
import { fmtElapsed, fmtWhen } from './eventTime'
import { qtyRu } from './pharmacistReport'

const KINDS: readonly PharmacistEventKind[] = ['all', 'shown', 'accepted', 'sales', 'promo']

export function PharmacistEvents({ id, period }: { id: string; period: PeriodParams }) {
  const t = useT()
  const [kind, setKind] = useState<PharmacistEventKind>('all')
  // Another period starts the list from its first page.
  const periodKey = `${period.from}/${period.to}`
  const [paging, setPaging] = useState({ periodKey, page: 0 })
  const page = paging.periodKey === periodKey ? paging.page : 0
  const { data, isError, error, isFetching, refetch } = usePharmacistEvents(id, kind, page, period)

  if (!data) {
    return (
      <div
        className="flex flex-wrap items-center gap-3 px-4 py-5 text-[13px] text-ink-500"
        role={isError ? 'alert' : 'status'}
      >
        {isError ? describeError(error) : t('prep.evLoading')}
        {isError && (
          <Button size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching}>
            {t('common.retry')}
          </Button>
        )}
      </div>
    )
  }
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize))
  const go = (next: number) => setPaging({ periodKey, page: next })
  return (
    <div className="px-3 py-4 sm:px-4" data-testid="prep-events">
      <div
        className="scrollbar-thin -mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1"
        role="group"
        aria-label={t('prep.evAria')}
      >
        {KINDS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={kind === value}
            onClick={() => {
              setKind(value)
              go(0)
            }}
            className={`h-9 shrink-0 whitespace-nowrap rounded-md border px-3 text-[12px] font-bold transition-colors ${
              kind === value
                ? 'border-brand-green-700 bg-brand-green-700 text-white'
                : 'hairline bg-paper-card text-ink-700 hover:text-ink-900'
            }`}
          >
            {t(`prep.ev.${value}`)} <span className="num">{formatNum(data.counts[value])}</span>
          </button>
        ))}
      </div>
      {isError && (
        <p role="alert" className="mb-2 text-[12px] font-semibold text-accent-danger">
          {t('common.staleWarn', { e: describeError(error) })}
        </p>
      )}
      {data.entries.length === 0 ? (
        <p className="py-3 text-[13px] text-ink-500">{t('prep.evEmpty')}</p>
      ) : (
        <ul className={`flex flex-col gap-2 ${isFetching ? 'opacity-70' : ''}`}>
          {data.entries.map((entry) => (
            <li
              key={`${entry.type}-${entry.id}`}
              className="hairline rounded-md border bg-paper-card px-3 py-2.5"
              data-testid={`prep-event-${entry.id}`}
            >
              {entry.type === 'tip' ? <Tip entry={entry} /> : <Sale entry={entry} />}
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav className="mt-3 flex items-center justify-end gap-2" aria-label={t('subst.pages')}>
          <IconButton
            tip={t('recan.prev')}
            aria-label={t('recan.prev')}
            disabled={data.page === 0 || isFetching}
            onClick={() => go(data.page - 1)}
          >
            <IconChevLeft size={16} />
          </IconButton>
          <span className="num text-[12px] text-ink-500">
            {t('recan.page', { page: data.page + 1, total: pages })}
          </span>
          <IconButton
            tip={t('recan.next')}
            aria-label={t('recan.next')}
            disabled={data.page + 1 >= pages || isFetching}
            onClick={() => go(data.page + 1)}
          >
            <IconChevRight size={16} />
          </IconButton>
        </nav>
      )}
    </div>
  )
}

/** The kind of the entry, when and where, and its sum on the right. */
function EntryHead({ entry, chip, tone }: { entry: PharmacistEventDto; chip: string; tone: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className={`chip ${tone}`}>{chip}</span>
      <span className="num text-[12px] text-ink-500">{fmtWhen(entry.at)}</span>
      <span className="min-w-0 text-[12px] text-ink-500 [overflow-wrap:anywhere]">{entry.pharmacyName}</span>
      <span className="num ml-auto whitespace-nowrap text-[13px] font-bold text-ink-900">
        {formatKzt(entry.amount)}
      </span>
    </div>
  )
}

function Tip({ entry }: { entry: PharmacistEventDto }) {
  const t = useT()
  return (
    <>
      <EntryHead entry={entry} chip={t('recan.kindShow')} tone={entry.accepted ? 'chip-green' : 'chip-ink'} />
      <div className="mt-1.5 text-[13px] font-bold text-ink-900 [overflow-wrap:anywhere]">{entry.title}</div>
      {entry.triggerName && (
        <div className="text-[12px] text-ink-500 [overflow-wrap:anywhere]">
          {t('recan.chose', { n: entry.triggerName })}
        </div>
      )}
      <div className={`text-[12px] font-semibold ${entry.accepted ? 'text-brand-green-700' : 'text-ink-500'}`}>
        {!entry.accepted
          ? t('prep.evNotAccepted')
          : entry.secondsToSale == null
            ? t('prep.evAccepted')
            : t('prep.evAcceptedIn', { t: fmtElapsed(entry.secondsToSale) })}
      </div>
    </>
  )
}

function Sale({ entry }: { entry: PharmacistEventDto }) {
  const t = useT()
  return (
    <>
      <EntryHead
        entry={entry}
        chip={entry.refund ? t('recan.kindRefund') : t('recan.kindSale')}
        tone={entry.refund ? 'chip-amber' : 'chip-blue'}
      />
      <ul className="mt-1.5 flex flex-col gap-1">
        {entry.items.map((item, i) => (
          <li key={i} className="flex items-baseline gap-2 text-[13px]">
            <span className="min-w-0 flex-1 text-ink-900 [overflow-wrap:anywhere]">
              {item.name || t('prep.evNoName')}
              {item.promo && <span className="chip chip-amber ml-2 py-0.5">{t('prep.evPromo')}</span>}
            </span>
            <span className="num whitespace-nowrap text-[12px] text-ink-500">
              {t('recan.units', { n: qtyRu(item.qty) })}
            </span>
            <span className="num w-[84px] whitespace-nowrap text-right text-[12px] text-ink-700">
              {formatKzt(item.total)}
            </span>
          </li>
        ))}
      </ul>
      {entry.tips.length > 0 && (
        <div className="mt-1 text-[12px] font-semibold text-brand-green-700 [overflow-wrap:anywhere]">
          {t('prep.evByTip', { v: entry.tips.join(', ') })}
        </div>
      )}
      {entry.refund && <div className="mt-1 text-[12px] text-ink-500">{t('prep.evRefund')}</div>}
    </>
  )
}
