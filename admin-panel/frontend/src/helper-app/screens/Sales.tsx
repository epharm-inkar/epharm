// «Продажи»: what changed against the same days before, said in words, on a map of the viewer's own cities.

import { useMemo, useState } from 'react'
import type { HelperBrief, HelperPharmacy, HelperReport } from '../api'
import { growthColor, money, plural, signed } from '../format'
import { citiesOf, pharmacyGrowth, type City, type Group, type Section, sectionOfTab } from '../model'
import { periodText } from '../period'
import { KzMap } from '../viz/KzMap'
import { NetworkTable } from './NetworkTable'

interface Props {
  report: HelperReport
  brief: HelperBrief | undefined
  go: (s: Section) => void
  openGroup: (g: Group) => void
}


export function Sales({ report, brief, go, openGroup }: Props) {
  const [city, setCity] = useState<string | null>(null)
  const { mapped, unmapped } = useMemo(() => citiesOf(report.pharmacies), [report])
  const all = [...mapped, ...unmapped]
  const chosen = all.find((c) => c.name === city) ?? null
  const period = periodText(report)
  const falling = [...all].filter((c) => (c.growth ?? 0) < 0).sort((a, b) => (a.growth ?? 0) - (b.growth ?? 0)).slice(0, 4)
  const rising = [...all].filter((c) => (c.growth ?? 0) > 0).sort((a, b) => (b.growth ?? 0) - (a.growth ?? 0)).slice(0, 4)


  return (
    <>
      {brief && (
        <section className="hs-glass hs-ai" style={{ marginTop: 18 }}>
          <span className="hs-ai-tag"><span className="hs-orb" style={{ width: 14, height: 14 }} /> Главное</span>
          <p className="hs-ai-text" style={{ fontSize: 'clamp(18px, 1.8vw, 23px)' }}>{brief.headline}</p>
          {brief.findings.length > 0 && (
            <ol style={{ margin: '14px 0 0', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 15, lineHeight: 1.45 }}>
              {brief.findings.slice(0, 3).map((f, i) => (
                <li key={i}>
                  <b>{f.title}.</b> <span style={{ color: 'var(--ink-2)' }}>{f.action || f.text}</span>{' '}
                  <button className="hs-link" onClick={() => go(sectionOfTab(f.tab))}>подробнее</button>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      <section className="hs-glass hs-card" style={{ marginTop: 18 }}>
        <div className="hs-row" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>{period.now} против {period.before}</h3>
          <span className="hs-tag ai" style={{ whiteSpace: 'normal' }}>фиолетовые колонки: отзывы и прослушка, пока на примерах</span>
        </div>
        <NetworkTable report={report} openGroup={openGroup} />
      </section>

      <div className="hs-grid hs-hero">
        <section className="hs-glass hs-card" style={{ padding: 14 }}>
          <div className="hs-row" style={{ padding: '6px 8px 0' }}>
            <h3 style={{ margin: 0 }}>Города на карте</h3>
            <span className="hs-muted" style={{ fontSize: 12 }}>круг больше, где больше выручка</span>
          </div>
          <KzMap cities={mapped} selected={city} onSelect={setCity} />
          <div className="hs-legend" style={{ position: 'static', padding: '0 8px 4px' }}>падение <span /> рост</div>
          {unmapped.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: '8px 8px 4px' }}>
              {unmapped.map((c) => (
                <button key={c.name} className="hs-chip" onClick={() => setCity(c.name)} style={{ padding: '5px 10px', fontSize: 12 }}>
                  {c.name} <b style={{ color: growthColor(c.growth) }}>{signed(c.growth)}</b>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="hs-glass hs-card">
          {chosen ? (
            <>
              <div className="hs-row">
                <h3 style={{ margin: 0 }}>{chosen.name}</h3>
                <button className="hs-btn" onClick={() => setCity(null)}>Все города</button>
              </div>
              <p style={{ margin: '8px 0 14px', color: 'var(--ink-2)', fontSize: 14 }}>
                {chosen.pharmacies} {plural(chosen.pharmacies, 'аптека', 'аптеки', 'аптек')} · {money(chosen.amount)}, {period.beforeShort} было {money(chosen.before)}
              </p>
              <PharmacyRows list={chosen.list} />
            </>
          ) : (
            <>
              <h3>Где просело</h3>
              <CityRows cities={falling} pick={setCity} empty="Ни один город не просел" />
              <h3 style={{ marginTop: 22 }}>Где растёт</h3>
              <CityRows cities={rising} pick={setCity} empty="Роста пока нет" />
              <p className="hs-muted" style={{ fontSize: 12, margin: '16px 0 0' }}>Нажмите на город, чтобы увидеть его аптеки</p>
            </>
          )}
        </section>
      </div>

    </>
  )
}

function CityRows({ cities, pick, empty }: { cities: City[]; pick: (n: string) => void; empty: string }) {
  if (cities.length === 0) return <p className="hs-muted" style={{ fontSize: 14 }}>{empty}</p>
  return (
    <div className="hs-rows">
      {cities.map((c) => (
        <button key={c.name} className="hs-rowbtn" onClick={() => pick(c.name)}>
          <span>
            <b>{c.name}</b> <span className="hs-muted" style={{ fontSize: 13 }}>· {c.pharmacies} {plural(c.pharmacies, 'аптека', 'аптеки', 'аптек')}</span>
          </span>
          <b style={{ color: growthColor(c.growth) }}>{signed(c.growth)}</b>
        </button>
      ))}
    </div>
  )
}

function PharmacyRows({ list }: { list: HelperPharmacy[] }) {
  const sorted = [...list].sort((a, b) => (pharmacyGrowth(a) ?? 0) - (pharmacyGrowth(b) ?? 0))
  return (
    <div className="hs-rows" style={{ maxHeight: 420, overflowY: 'auto' }}>
      {sorted.map((p) => {
        const g = pharmacyGrowth(p)
        return (
          <div key={p.profileId} className="hs-rowbtn" style={{ cursor: 'default' }}>
            <span style={{ minWidth: 0 }}>
              <b>№ {p.number}</b>
              <span className="hs-muted" style={{ fontSize: 13 }}> · {p.address || p.name}</span>
              <span className="hs-muted" style={{ display: 'block', fontSize: 12 }}>
                {money(p.figures.amount)}, было {money(p.figures.amountBefore)}{p.manager ? ` · МАС ${p.manager}` : ''}
              </span>
            </span>
            <b style={{ color: growthColor(g) }}>{signed(g)}</b>
          </div>
        )
      })}
    </div>
  )
}
