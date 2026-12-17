// «Товары»: what fell, what grew, how promo sells and which everyday products the shelves miss. Every row opens the
// product: where it is in stock, where it ran out, when it last sold.

import type { HelperGap, HelperReport } from '../api'
import { growth, growthColor, money, signed } from '../format'
import { periodText } from '../period'
import { ProductTable } from './ProductTable'

export function Products({ report, openProduct }: { report: HelperReport; openProduct: (id: number) => void }) {
  const of = report.scope.pharmacies
  const period = periodText(report)
  const promoG = growth(report.totals.promoAmount, report.totals.promoAmountBefore)
  return (
    <>
      <section className="hs-section" style={{ marginTop: '1.6em' }}>
        <h2>Падают сильнее всех</h2>
        <p className="hs-lead">{period.now} против {period.before}. «Есть в аптеках»: где товар лежит на полке сейчас</p>
        <ProductTable products={report.fallers} of={of} open={openProduct} empty="Ничего заметно не упало" />
      </section>

      <section className="hs-section">
        <h2>Растут сильнее всех</h2>
        <p className="hs-lead">Проверьте запас у растущих, чтобы не закончились</p>
        <ProductTable products={report.risers} of={of} open={openProduct} empty="Заметного роста нет" />
      </section>

      <section className="hs-section">
        <h2>Промо-товары</h2>
        <p className="hs-lead">
          Всё промо: {money(report.totals.promoAmount)}, <span style={{ color: growthColor(promoG) }}>{signed(promoG)}</span> к {period.before}
        </p>
        <ProductTable products={report.promoProducts} of={of} open={openProduct} empty="Промо-товаров в продажах нет" />
      </section>

      <section className="hs-section">
        <h2>Ходовых товаров нет на полках</h2>
        <p className="hs-lead">Их продаёт большинство аптек сети, а в этих аптеках за 4 недели не было ни одной продажи</p>
        <Gaps gaps={report.gaps.missing} open={openProduct} />
      </section>
    </>
  )
}

function Gaps({ gaps, open }: { gaps: HelperGap[]; open: (id: number) => void }) {
  if (gaps.length === 0) return <p className="hs-muted">Все ходовые товары на месте</p>
  return (
    <div className="hs-table-wrap">
      <table className="hs-table">
        <thead>
          <tr>
            <th>Товар</th>
            <th>Нет в аптеках</th>
            <th className="wide">Недополучаем в неделю</th>
          </tr>
        </thead>
        <tbody>
          {gaps.map((g) => (
            <tr key={g.productId} className="click" tabIndex={0} onClick={() => open(g.productId)} onKeyDown={(e) => e.key === 'Enter' && open(g.productId)}>
              <td>
                <b>{g.name}</b>
                <span className="hint">{g.manufacturer}</span>
              </td>
              <td className="hs-num">{g.pharmacies} из {g.of}</td>
              <td className="wide hs-down">{money(Math.round(g.weeklyPerPharmacy * g.pharmacies))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
