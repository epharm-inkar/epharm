// An opened row of «Отчёт по промо-товарам» (Sasha, 05.12.2026: «при нажатии раскрывался список, какие замены и
// допродажи по этому промотовару есть»): every substitution and cross-sell of the promo with how its tip worked.

import { Link } from 'react-router-dom'
import { useT } from '@/i18n'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import type { PromoOfferStatDto, PromoProductRowDto } from '@/lib/api-types'
import { conversion } from './promoProductsReport'

const KINDS = ['substitution', 'crosssell'] as const

export function PromoOffers({ row }: { row: PromoProductRowDto }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-4 p-3 sm:p-4" data-testid={`pp-offers-${row.id}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-600">
        {row.bonus > 0 && <span>{t('pp.bonus', { v: formatKzt(row.bonus) })}</span>}
        <span>{t('pp.receiptsIn', { r: formatNum(row.receipts), p: formatNum(row.pharmacies) })}</span>
        <Link to={`/promo/${encodeURIComponent(row.id)}`} className="font-bold text-brand-green-700 hover:underline">
          {t('pp.openPromo')}
        </Link>
      </div>
      {row.offers.length === 0 ? (
        <p className="text-[13px] text-ink-600" data-testid="pp-offers-none">
          {t('pp.noOffers')}
        </p>
      ) : (
        KINDS.map((kind) => {
          const offers = row.offers.filter((offer) => offer.kind === kind)
          return (
            <section key={kind} aria-label={t(`pp.kind.${kind}`)}>
              <h4 className="text-[13px] font-extrabold text-ink-900">
                {t(`pp.kind.${kind}`)} <span className="font-semibold text-ink-500">({formatNum(offers.length)})</span>
              </h4>
              <p className="mb-2 text-[12px] text-ink-500">{t(`pp.kindHint.${kind}`)}</p>
              {offers.length === 0 ? (
                <p className="text-[12px] text-ink-500">{t('pp.kindNone')}</p>
              ) : (
                <ul className="divide-y divide-ink-100 rounded-md border border-ink-100 bg-paper-card">
                  {offers.map((offer) => (
                    <OfferLine key={offer.ruleId} offer={offer} />
                  ))}
                </ul>
              )}
            </section>
          )
        })
      )}
    </div>
  )
}

function OfferLine({ offer }: { offer: PromoOfferStatDto }) {
  const t = useT()
  const pct = conversion(offer.shown, offer.done)
  return (
    <li className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-3 py-2 text-[13px]" data-testid={`pp-offer-${offer.ruleId}`}>
      <span className="min-w-0 flex-1 basis-[220px] [overflow-wrap:anywhere]">
        <span className="font-bold text-ink-900">{offer.trigger || t('pp.noTrigger')}</span>
        {offer.status !== 'active' && (
          <span className="ml-2 rounded bg-ink-100 px-1.5 py-0.5 text-[11px] font-semibold text-ink-600">
            {t(`pp.status.${offer.status}`)}
          </span>
        )}
      </span>
      <span className="num whitespace-nowrap text-ink-700">{t('pp.offerShown', { n: formatNum(offer.shown) })}</span>
      <span
        className={`num whitespace-nowrap ${offer.done > 0 ? 'font-extrabold text-brand-green-700' : 'text-ink-500'}`}
      >
        {t('pp.offerDone', { n: formatNum(offer.done) })}
        {pct !== null && ` (${pct}%)`}
      </span>
      {offer.amount > 0 && <span className="num whitespace-nowrap text-ink-700">{formatKzt(offer.amount)}</span>}
    </li>
  )
}
