// The list of «Замены по подсказкам»: one table for pharmacists, pharmacies, cities and divisions.

import { formatKzt, formatNum } from '@/mocks/fixtures'
import { useT } from '@/i18n'
import { percentRu } from './pharmacistUsage'
import { share } from './substitutionSellers.sort'
import type { Dimension, GroupRow } from './substitutionGroups'

interface Props {
  by: Dimension
  rows: (GroupRow & { title: string })[]
  /** The number of the first row of the page. */
  from: number
  onOpen: (id: string) => void
}

export function SubstitutionTable({ by, rows, from, onOpen }: Props) {
  const t = useT()
  const place = by !== 'seller'
  // A city has no second column of its own: the number of its pharmacies stands there.
  const second = { seller: 'subst.col.pharmacy', pharmacy: 'subst.colCity', city: 'subst.colPharmacies', division: 'subst.colDirector', manager: 'subst.colDirector' } as const
  const led = by === 'division' || by === 'manager'
  return (
    <table className="w-full text-[13px]" data-testid="an-subst-table">
      <thead className="hairline border-b">
        <tr className="text-left text-[10px] font-bold text-ink-500 sm:text-[11px] sm:uppercase sm:tracking-[0.06em]">
          <th className="w-6 py-2.5 pr-1 sm:w-8 sm:pr-2">№</th>
          <th className="py-2.5 pr-2 sm:pr-3">{t(`subst.col.${by}`)}</th>
          <th className="hidden py-2.5 pr-3 md:table-cell">{t(second[by])}</th>
          {led && <th className="hidden py-2.5 pr-3 text-right md:table-cell">{t('subst.colPharmacies')}</th>}
          {place && <th className="hidden py-2.5 pr-3 text-right lg:table-cell">{t('subst.colSellersDone')}</th>}
          <th className="py-2.5 pr-2 text-right sm:pr-3">{t('subst.colShown')}</th>
          <th className="py-2.5 pr-2 text-right sm:pr-3">{t('subst.colDone')}</th>
          <th className="py-2.5 text-right sm:pr-3">{t('subst.colShare')}</th>
          <th className="hidden py-2.5 text-right sm:table-cell">{t('subst.colAmount')}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-ink-100">
        {rows.map((row, i) => {
          const sellersOf = t('subst.sellersOf', { n: formatNum(row.sellersDone), m: formatNum(row.sellers) })
          const pharmaciesN = t('subst.pharmaciesN', { n: formatNum(row.pharmacies) })
          const under = {
            seller: row.sub,
            pharmacy: row.sub,
            city: pharmaciesN,
            division: [row.sub, pharmaciesN].filter(Boolean).join(' · '),
            manager: [row.sub, pharmaciesN].filter(Boolean).join(' · '),
          }[by]
          return (
            <tr key={row.id} className="hover:bg-paper-hover" data-testid={`an-subst-row-${row.id}`}>
              <td className="num py-2.5 pr-1 align-top text-[12px] font-bold text-ink-400 sm:pr-2">{from + i}</td>
              <td className="py-2.5 pr-2 [overflow-wrap:anywhere] sm:pr-3">
                {place ? (
                  <button
                    type="button"
                    onClick={() => onOpen(row.id)}
                    aria-label={t('subst.open', { v: row.title })}
                    className="min-h-8 break-words text-left font-extrabold text-brand-green-700 underline-offset-2 hover:underline"
                  >
                    {row.title}
                  </button>
                ) : (
                  <div className="break-words font-extrabold text-ink-900">{row.title}</div>
                )}
                {under && <div className="text-[11px] text-ink-500 md:hidden">{under}</div>}
                {place && (
                  <div className="text-[11px] text-ink-500 lg:hidden">
                    {t('subst.sellersN', { n: formatNum(row.sellersDone), m: formatNum(row.sellers) })}
                  </div>
                )}
              </td>
              <td className={`hidden py-2.5 pr-3 text-ink-600 md:table-cell ${by === 'city' ? 'num' : ''}`}>
                {by === 'city' ? formatNum(row.pharmacies) : row.sub}
              </td>
              {led && (
                <td className="num hidden py-2.5 pr-3 text-right text-ink-600 md:table-cell">{formatNum(row.pharmacies)}</td>
              )}
              {place && <td className="num hidden py-2.5 pr-3 text-right text-ink-600 lg:table-cell">{sellersOf}</td>}
              <td className="num py-2.5 pr-2 text-right text-ink-600 sm:pr-3">{formatNum(row.shown)}</td>
              <td className="num py-2.5 pr-2 text-right font-extrabold text-brand-green-700 sm:pr-3">{formatNum(row.done)}</td>
              <td className="num py-2.5 text-right font-bold text-ink-900 sm:pr-3">
                {percentRu(Math.round(share(row) * 1000) / 10)}
              </td>
              <td className="num hidden whitespace-nowrap py-2.5 text-right text-ink-600 sm:table-cell">
                {formatKzt(row.amount)}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
