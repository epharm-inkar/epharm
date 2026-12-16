// «Товары»: four things the AI points at first, then rockets and anchors, what is missing and how promo sells.

import type { HelperGap, HelperProduct, HelperReport } from '../api'
import { growth, growthColor, money, plural, signed } from '../format'
import { BarRow } from '../viz/Bits'

const TOP = 7

function productGrowth(p: HelperProduct) {
  return growth(p.amount, p.amountBefore)
}

export function Products({ report }: { report: HelperReport }) {
  const rise = report.risers[0]
  const fall = report.fallers[0]
  const stopped = report.gaps.stopped[0] ?? report.gaps.missing[0]
  const weakPromo = [...report.promoProducts].filter((p) => p.productId !== fall?.productId).sort((a, b) => (productGrowth(a) ?? 0) - (productGrowth(b) ?? 0))[0]
  const of = report.scope.pharmacies

  const labels = [
    rise && { tag: 'Ракета', cls: 'up', name: rise.name, big: signed(productGrowth(rise)), text: `Продажи выросли до ${money(rise.amount)}. Проверьте запас, чтобы не кончился.` },
    fall && { tag: 'Якорь', cls: 'down', name: fall.name, big: signed(productGrowth(fall)), text: `Было ${money(fall.amountBefore)}, стало ${money(fall.amount)}. Узнайте у МАС, что случилось.` },
    stopped && { tag: 'Пропал с полок', cls: 'warn', name: stopped.name, big: `${stopped.pharmacies} ${plural(stopped.pharmacies, 'аптека', 'аптеки', 'аптек')}`, text: `Ходовой товар не продаётся неделю. Сеть теряет около ${money(lost(stopped))} в неделю.` },
    weakPromo && { tag: 'Промо отстаёт', cls: 'ai', name: weakPromo.name, big: signed(productGrowth(weakPromo)), text: 'Промо-товар продаётся хуже прошлого периода: напомните фармацевтам предлагать его.' },
  ].filter(Boolean) as { tag: string; cls: string; name: string; big: string; text: string }[]

  const maxRise = Math.max(1, ...report.risers.slice(0, TOP).map((p) => p.amount - p.amountBefore))
  const maxFall = Math.max(1, ...report.fallers.slice(0, TOP).map((p) => p.amountBefore - p.amount))
  const maxGap = Math.max(1, ...report.gaps.missing.slice(0, 10).map(lost))
  const maxPromo = Math.max(1, ...report.promoProducts.map((p) => p.amount))

  return (
    <>
      <div className="hs-grid hs-cols-4">
        {labels.map((l, i) => (
          <article key={l.tag} className="hs-glass hs-find" style={{ animationDelay: `${i * 70}ms` }}>
            <span className={`hs-tag ${l.cls}`}><span className="hs-orb" style={{ width: 10, height: 10 }} /> {l.tag}</span>
            <b>{l.name}</b>
            <div className="hs-big" style={{ fontSize: 30 }}>{l.big}</div>
            <p>{l.text}</p>
          </article>
        ))}
      </div>

      <section className="hs-glass hs-card" style={{ marginTop: 18 }}>
        <div className="hs-split">
          <div>
            <h3>Растут сильнее всех</h3>
            <div className="hs-bars">
              {report.risers.slice(0, TOP).map((p, i) => (
                <BarRow key={p.productId} name={p.name} value={`+${money(p.amount - p.amountBefore)}`} share={(p.amount - p.amountBefore) / maxRise} growth={Math.max(8, productGrowth(p) ?? 20)} delay={i * 50} />
              ))}
            </div>
          </div>
          <div>
            <h3>Падают сильнее всех</h3>
            <div className="hs-bars">
              {report.fallers.slice(0, TOP).map((p, i) => (
                <BarRow key={p.productId} name={p.name} value={`−${money(p.amountBefore - p.amount)}`} share={(p.amountBefore - p.amount) / maxFall} growth={Math.min(-8, productGrowth(p) ?? -20)} delay={i * 50} />
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="hs-grid hs-cols-2">
        <section className="hs-glass hs-card">
          <h3>Чего не хватает на полках</h3>
          <p className="hs-muted" style={{ fontSize: 13, margin: '-6px 0 14px' }}>
            Ходовые товары, которые продаёт большинство аптек сети, а здесь их нет
          </p>
          <div className="hs-bars">
            {report.gaps.missing.slice(0, 10).map((gp, i) => (
              <BarRow key={gp.productId} name={`${gp.name} · нет в ${gp.pharmacies} из ${gp.of || of}`} value={`−${money(lost(gp))}`} share={lost(gp) / maxGap} growth={-12} delay={i * 40} />
            ))}
            {report.gaps.missing.length === 0 && <p className="hs-muted">Все ходовые товары на месте</p>}
          </div>
        </section>
        <section className="hs-glass hs-card">
          <h3>Промо-товары</h3>
          <p className="hs-muted" style={{ fontSize: 13, margin: '-6px 0 14px' }}>Цвет показывает рост к прошлому периоду</p>
          <div className="hs-bars">
            {report.promoProducts.slice(0, 10).map((p, i) => (
              <BarRow key={p.productId} name={p.name} value={signed(productGrowth(p))} share={p.amount / maxPromo} growth={productGrowth(p)} delay={i * 40} />
            ))}
            {report.promoProducts.length === 0 && <p className="hs-muted">Промо-товаров в продажах нет</p>}
          </div>
          <div style={{ marginTop: 14, fontSize: 13, color: growthColor(growth(report.totals.promoAmount, report.totals.promoAmountBefore)) }}>
            Всё промо: {money(report.totals.promoAmount)} · {signed(growth(report.totals.promoAmount, report.totals.promoAmountBefore))}
          </div>
        </section>
      </div>
    </>
  )
}

/** What the missing pharmacies would sell in a week at the network's usual pace. */
function lost(g: HelperGap): number {
  return Math.round(g.weeklyPerPharmacy * g.pharmacies)
}
