// «Продажи» of one view, top to bottom as a meeting reads it: what is wrong, the total, the table of people,
// the products that pull down (open one to see where it is), the cities.

import { useMemo, useState } from 'react'
import type { HelperBrief, HelperPharmacy, HelperReport } from '../api'
import { growth, growthColor, money, plural, signed } from '../format'
import { citiesOf, pharmacyGrowth, type City, type Group, type Section, sectionOfTab } from '../model'
import { periodText } from '../period'
import { DailyBars, Share, Stack } from '../viz/Charts'
import { KzMap } from '../viz/KzMap'
import { NetworkTable } from './NetworkTable'
import { ProductTable } from './ProductTable'

interface Props {
  report: HelperReport
  brief: HelperBrief | undefined
  briefLoading: boolean
  go: (s: Section) => void
  openGroup: (g: Group) => void
  openProduct: (id: number) => void
}

export function Sales({ report, brief, briefLoading, go, openGroup, openProduct }: Props) {
  const level = report.scope.role === 'director' ? 'дивизионам' : report.scope.role === 'division' ? 'МАС' : 'аптекам'

  return (
    <>
      <WhatsWrong brief={brief} loading={briefLoading} go={go} />

      <Kpis report={report} />

      <section className="hs-section">
        <h2>По {level}</h2>
        <p className="hs-lead">
          {report.scope.role === 'director' || report.scope.role === 'division' ? 'Нажмите на строку, чтобы открыть её аптеки. ' : ''}
          Колонки «пример» показывают, как будут выглядеть отзывы и прослушка
        </p>
        <NetworkTable report={report} openGroup={openGroup} />
      </section>

      <section className="hs-section">
        <h2>Товары, которые тянут вниз</h2>
        <p className="hs-lead">Нажмите на товар: где он есть, где закончился и когда продавался последний раз</p>
        <ProductTable products={report.fallers.slice(0, 5)} of={report.scope.pharmacies} open={openProduct} empty="Ничего заметно не упало" />
        <p style={{ marginTop: '0.8em' }}>
          <button className="hs-link" onClick={() => go('products')}>Все товары</button>
        </p>
      </section>

      <Cities report={report} />
    </>
  )
}

function WhatsWrong({ brief, loading, go }: { brief: HelperBrief | undefined; loading: boolean; go: (s: Section) => void }) {
  if (!brief) {
    return (
      <section className="hs-note hs-section" style={{ marginTop: '1.4em' }}>
        <h2>Что не так</h2>
        <p className="hs-headline">{loading ? 'Помощник разбирает продажи…' : 'Разбор пока не готов, цифры ниже уже точные'}</p>
      </section>
    )
  }
  return (
    <section className="hs-note hs-section" style={{ marginTop: '1.4em' }}>
      <h2>Что не так</h2>
      <p className="hs-headline">{brief.headline}</p>
      {brief.findings.length > 0 && (
        <ol className="hs-points">
          {brief.findings.slice(0, 3).map((f, i) => (
            <li key={i}>
              <i>{i + 1}</i>
              <div>
                <b>{f.title}</b>
                <p>
                  {f.action || f.text}{' '}
                  <button className="hs-link hs-tv-hide" onClick={() => go(sectionOfTab(f.tab))}>Подробнее</button>
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="hs-faint" style={{ marginTop: '1em' }}>{brief.engine.startsWith('ai') ? 'Разбор сделал ИИ по продажам Стандарт-Н' : 'Выводы по правилам из продаж Стандарт-Н'}</p>
    </section>
  )
}

function Cities({ report }: { report: HelperReport }) {
  const [city, setCity] = useState<string | null>(null)
  const { mapped, unmapped } = useMemo(() => citiesOf(report.pharmacies), [report])
  const all = [...mapped, ...unmapped]
  if (all.length <= 1) return null
  const chosen = all.find((c) => c.name === city) ?? null
  const period = periodText(report)
  const falling = all.filter((c) => (c.growth ?? 0) <= -2).sort((a, b) => (a.growth ?? 0) - (b.growth ?? 0)).slice(0, 5)
  const rising = all.filter((c) => (c.growth ?? 0) >= 2).sort((a, b) => (b.growth ?? 0) - (a.growth ?? 0)).slice(0, 5)

  return (
    <section className="hs-section hs-grid2">
      <div>
        <h2 style={{ fontSize: '1.3em', fontWeight: 600 }}>Города</h2>
        <p className="hs-lead hs-muted" style={{ marginBottom: '0.6em' }}>Круг больше, где больше выручка. Нажмите на город</p>
        <div className="hs-map">
          <KzMap cities={mapped} selected={city} onSelect={setCity} />
        </div>
        {unmapped.length > 0 && (
          <div className="hs-row" style={{ marginTop: '0.6em' }}>
            {unmapped.map((c) => (
              <button key={c.name} className="hs-btn" onClick={() => setCity(c.name)}>
                {c.name} <span style={{ color: growthColor(c.growth) }}>{signed(c.growth)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div>
        {chosen ? (
          <>
            <div className="hs-row" style={{ justifyContent: 'space-between' }}>
              <h2 style={{ fontSize: '1.3em', fontWeight: 600 }}>{chosen.name}</h2>
              <button className="hs-btn" onClick={() => setCity(null)}>Все города</button>
            </div>
            <p className="hs-muted" style={{ margin: '0.3em 0 0.6em' }}>
              {chosen.pharmacies} {plural(chosen.pharmacies, 'аптека', 'аптеки', 'аптек')} · {money(chosen.amount)}, {period.beforeShort} было {money(chosen.before)}
            </p>
            <PharmacyRows list={chosen.list} />
          </>
        ) : (
          <>
            <h2 style={{ fontSize: '1.1em', fontWeight: 600 }}>Где просело</h2>
            <CityRows cities={falling} pick={setCity} empty="Ни один город заметно не просел" />
            <h2 style={{ fontSize: '1.1em', fontWeight: 600, marginTop: '1.4em' }}>Где растёт</h2>
            <CityRows cities={rising} pick={setCity} empty="Заметного роста нет" />
          </>
        )}
      </div>
    </section>
  )
}

function CityRows({ cities, pick, empty }: { cities: City[]; pick: (n: string) => void; empty: string }) {
  if (cities.length === 0) return <p className="hs-muted">{empty}</p>
  return (
    <table className="hs-table">
      <tbody>
        {cities.map((c) => (
          <tr key={c.name} className="click" tabIndex={0} onClick={() => pick(c.name)} onKeyDown={(e) => e.key === 'Enter' && pick(c.name)}>
            <td>
              <b>{c.name}</b>
              <span className="hint">{c.pharmacies} {plural(c.pharmacies, 'аптека', 'аптеки', 'аптек')}</span>
            </td>
            <td><span className="hs-num" style={{ color: growthColor(c.growth) }}>{signed(c.growth)}</span></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function PharmacyRows({ list }: { list: HelperPharmacy[] }) {
  const sorted = [...list].sort((a, b) => (pharmacyGrowth(a) ?? 0) - (pharmacyGrowth(b) ?? 0))
  return (
    <div style={{ maxHeight: '28em', overflowY: 'auto' }}>
      <table className="hs-table">
        <tbody>
          {sorted.map((p) => {
            const g = pharmacyGrowth(p)
            return (
              <tr key={p.profileId}>
                <td>
                  <b>№ {p.number}</b> <span className="hs-muted">{p.address || p.name}</span>
                  <span className="hint">{money(p.figures.amount)}, было {money(p.figures.amountBefore)}{p.manager ? ` · МАС ${p.manager}` : ''}</span>
                </td>
                <td><span className="hs-num" style={{ color: growthColor(g) }}>{signed(g)}</span></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// The figures as cards, each with its question (owner's notes 17.12.2026): the revenue large with its days,
// then receipts, promo share and how many pharmacies fell, smaller.
function Kpis({ report }: { report: HelperReport }) {
  const period = periodText(report)
  const t = report.totals
  const g = growth(t.amount, t.amountBefore)
  const avg = t.receipts > 0 ? t.amount / t.receipts : 0
  const avgBefore = t.receiptsBefore > 0 ? t.amountBefore / t.receiptsBefore : 0
  const share = t.amount > 0 ? t.promoAmount / t.amount : 0
  const shareBefore = t.amountBefore > 0 ? t.promoAmountBefore / t.amountBefore : null
  const pct = (x: number) => (x * 100).toLocaleString('ru-RU', { maximumFractionDigits: 1 })
  let up = 0, flat = 0, down = 0
  for (const p of report.pharmacies) {
    const x = pharmacyGrowth(p)
    if (x == null) continue
    if (x >= 2) up++
    else if (x <= -2) down++
    else flat++
  }
  return (
    <section className="hs-kpi-grid">
      <article className="hs-card hs-kpi main">
        <p className="q">Растёт ли выручка?</p>
        <div className="hs-total">
          <span className="big">{money(t.amount)}</span>
          <span className="chg" style={{ color: growthColor(g) }}>{signed(g)}</span>
        </div>
        <p className="hs-total-sub">
          {period.now} · {period.beforeShort} {money(t.amountBefore)}
        </p>
        <DailyBars days={report.daily} />
      </article>
      <article className="hs-card hs-kpi">
        <p className="q">Сколько покупок?</p>
        <b className="v">{t.receipts.toLocaleString('ru-RU')} <small>чеков</small></b>
        <p className="d" style={{ color: growthColor(growth(t.receipts, t.receiptsBefore)) }}>{signed(growth(t.receipts, t.receiptsBefore))} к {period.before}</p>
        <p className="hs-faint">Средний чек {money(Math.round(avg))}, было {money(Math.round(avgBefore))}</p>
      </article>
      <article className="hs-card hs-kpi">
        <p className="q">Продаём ли промо?</p>
        <b className="v">{pct(share)}% <small>выручки</small></b>
        <Share now={share} before={shareBefore} />
        <p className="hs-faint">
          {money(t.promoAmount)}{shareBefore != null ? ` · черта: было ${pct(shareBefore)}%` : ''}
        </p>
      </article>
      <article className="hs-card hs-kpi">
        <p className="q">Где просело?</p>
        <b className="v">{down} <small>из {report.pharmacies.length} {plural(report.pharmacies.length, 'аптеки', 'аптек', 'аптек')}</small></b>
        <Stack
          parts={[
            { label: 'Растут', value: up, color: 'var(--up)' },
            { label: 'Ровно', value: flat, color: '#d0d5dd' },
            { label: 'Падают', value: down, color: 'var(--down)' },
          ]}
        />
      </article>
    </section>
  )
}
