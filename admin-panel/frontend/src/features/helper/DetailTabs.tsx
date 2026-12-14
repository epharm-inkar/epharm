import { growth, money, pharmacyLabel, plural, signed, tone } from './format'
import type { HelperGap, HelperProduct, HelperReport } from './helperApi'

function ProductList({ title, items, empty }: { title: string; items: HelperProduct[]; empty: string }) {
  const max = Math.max(1, ...items.map((p) => Math.abs(p.amount - p.amountBefore)))
  return (
    <div>
      <h3 className="mb-2 text-[13px] font-bold text-ink-700">{title}</h3>
      {!items.length && <p className="text-[13px] text-ink-400">{empty}</p>}
      <ul className="space-y-2">
        {items.map((p) => {
          const diff = p.amount - p.amountBefore
          const g = growth(p.amount, p.amountBefore)
          return (
            <li key={p.productId} className="helper-item">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-ink-800">
                    {p.name}
                    {p.promo && <span className="helper-promo-badge">промо</span>}
                  </div>
                  <div className="truncate text-[12px] text-ink-400">{p.manufacturer || '—'}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-semibold text-ink-800">{money(diff)}</div>
                  <div className={`helper-delta tone-${tone(g)}`}>{g === null ? 'новый' : signed(g)}</div>
                </div>
              </div>
              <div className="helper-bar" aria-hidden>
                <i className={diff >= 0 ? 'is-up' : 'is-down'} style={{ width: `${(Math.abs(diff) / max) * 100}%` }} />
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function ProductsTab({ report }: { report: HelperReport }) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <ProductList title="Растут сильнее всего" items={report.risers} empty="Ничего не выросло" />
      <ProductList title="Проседают сильнее всего" items={report.fallers} empty="Ничего не просело" />
    </div>
  )
}

function GapList({ title, hint, items, lost }: { title: string; hint: string; items: HelperGap[]; lost: string }) {
  return (
    <div>
      <h3 className="text-[13px] font-bold text-ink-700">{title}</h3>
      <p className="mb-2 text-[12px] text-ink-400">{hint}</p>
      {!items.length && <p className="text-[13px] text-ink-400">Таких товаров нет</p>}
      <ul className="space-y-2">
        {items.map((g) => (
          <li key={g.productId} className="helper-item">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold text-ink-800">{g.name}</div>
                <div className="truncate text-[12px] text-ink-400">{g.manufacturer || '—'}</div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-semibold text-ink-800">
                  {g.of > 1 ? `${g.pharmacies} из ${g.of}` : 'нет'}
                </div>
                <div className="text-[12px] text-ink-400">
                  {lost} {money(g.weeklyPerPharmacy)}/нед.
                </div>
              </div>
            </div>
            {g.of > 1 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {g.where.map((n) => (
                  <span key={n} className="helper-chip">
                    № {n}
                  </span>
                ))}
                {g.pharmacies > g.where.length && (
                  <span className="helper-chip">ещё {g.pharmacies - g.where.length}</span>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What most of the network sells and these pharmacies do not, and what stopped selling a week ago. */
export function GapsTab({ report }: { report: HelperReport }) {
  const g = report.gaps
  const share = Math.round(g.coreShare * 100)
  return (
    <div>
      <p className="mb-4 max-w-3xl text-[13px] leading-relaxed text-ink-500">
        Ходовые товары: их продают {share}% и больше аптек сети за 4 недели ({g.coreProducts}{' '}
        {plural(g.coreProducts, 'товар', 'товара', 'товаров')}). Сумма справа: сколько в неделю за него берёт аптека,
        которая его продаёт (середина по сети).
      </p>
      <div className="grid gap-6 md:grid-cols-2">
        <GapList
          title="Нет в продаже"
          hint="За 4 недели ни одной продажи, хотя почти вся сеть его продаёт"
          items={g.missing}
          lost="у других"
        />
        <GapList
          title="Перестали продаваться"
          hint="Продавались, а за последние 7 дней ни одной продажи: похоже, кончились"
          items={g.stopped}
          lost="было"
        />
      </div>
    </div>
  )
}

/** Promo products: their level, change, the best ones, and the pharmacies that sell the least of them. */
export function PromoTab({ report }: { report: HelperReport }) {
  const t = report.totals
  const share = t.amount ? (t.promoAmount / t.amount) * 100 : 0
  const shareBefore = t.amountBefore ? (t.promoAmountBefore / t.amountBefore) * 100 : 0
  const pct = (v: number) => `${v.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`
  const lowest = report.pharmacies
    .filter((p) => p.figures.amount > 0)
    .map((p) => ({ p, share: (p.figures.promoAmount / p.figures.amount) * 100 }))
    .sort((a, b) => a.share - b.share)
    .slice(0, 6)
  const g = growth(t.promoAmount, t.promoAmountBefore)
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <div>
        <div className="helper-item">
          <div className="text-[12px] font-semibold text-ink-500">Промо-товары за {report.days} дней</div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3">
            <span className="text-[24px] font-bold text-ink-900">{money(t.promoAmount)}</span>
            <span className={`helper-delta tone-${tone(g)}`}>{signed(g)}</span>
          </div>
          <div className="mt-1 text-[13px] text-ink-500">
            {pct(share)} всех продаж, было {pct(shareBefore)}
          </div>
        </div>
        {report.pharmacies.length > 1 && (
          <>
            <h3 className="mb-2 mt-5 text-[13px] font-bold text-ink-700">Меньше всего промо в продажах</h3>
            <ul className="space-y-1.5">
              {lowest.map(({ p, share: s }) => (
                <li key={p.profileId} className="helper-row">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink-800">№ {p.number}</span>
                    <span className="block truncate text-[12px] text-ink-400">
                      {pharmacyLabel(p)}
                      {p.manager ? ` · ${p.manager}` : ''}
                    </span>
                  </span>
                  <span className="font-semibold text-ink-800">{pct(s)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <ProductList title="Промо-товары: что продаётся" items={report.promoProducts} empty="Промо-товаров в продажах нет" />
    </div>
  )
}
