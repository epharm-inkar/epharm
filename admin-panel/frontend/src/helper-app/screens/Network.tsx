// «Дивизионы»: every pharmacy a coloured square, a card per division (or manager), who fell and who grew.

import { useMemo } from 'react'
import type { HelperPharmacy, HelperReport } from '../api'
import { compact, growthColor, money, plural, signed } from '../format'
import { groupsOf, pharmacyGrowth, type Group } from '../model'
import { BarRow, Mosaic } from '../viz/Bits'

interface Props {
  report: HelperReport
  openGroup: (g: Group) => void
  openPharmacy: (p: HelperPharmacy) => void
}

const LIST = 8

export function Network({ report, openGroup, openPharmacy }: Props) {
  const groups = useMemo(() => groupsOf(report), [report])
  const all = useMemo(
    () => [...report.pharmacies].sort((a, b) => (pharmacyGrowth(a) ?? 0) - (pharmacyGrowth(b) ?? 0)),
    [report],
  )
  const worst = all.filter((p) => (pharmacyGrowth(p) ?? 0) < 0).slice(0, LIST)
  const best = [...all].reverse().filter((p) => (pharmacyGrowth(p) ?? 0) > 0).slice(0, LIST)
  const maxDrop = Math.max(1, ...worst.map((p) => Math.abs(pharmacyGrowth(p) ?? 0)))
  const maxRise = Math.max(1, ...best.map((p) => pharmacyGrowth(p) ?? 0))
  const level = report.scope.role === 'director' ? 'Дивизионы' : report.scope.role === 'division' ? 'МАС дивизиона' : 'Города'

  return (
    <>
      <section className="hs-glass hs-card" style={{ marginTop: 22 }}>
        <div className="hs-row" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0 }}>Все аптеки одним взглядом</h3>
          <span className="hs-muted" style={{ fontSize: 13 }}>каждая клетка — аптека, слева самые просевшие</span>
        </div>
        <Mosaic items={all.map((p) => ({ id: String(p.profileId), growth: pharmacyGrowth(p), title: `№ ${p.number}, ${p.city}` }))} />
      </section>

      <h2 className="hs-label" style={{ margin: '30px 0 0' }}>{level}</h2>
      <div className="hs-grid hs-cols-3">
        {groups.map((g, i) => {
          const clickable = g.role !== 'pharmacy' && g.id !== '—'
          const body = (
            <>
              <div className="hs-row">
                <div style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 17 }}>{g.title}</b>
                  <div className="hs-muted" style={{ fontSize: 13, marginTop: 2 }}>
                    {g.person && g.role === 'division' ? `${g.person} · ` : ''}
                    {g.pharmacies.length} {plural(g.pharmacies.length, 'аптека', 'аптеки', 'аптек')}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="hs-big" style={{ fontSize: 26, color: growthColor(g.growth) }}>{signed(g.growth)}</div>
                  <div className="hs-muted" style={{ fontSize: 12 }}>{money(g.amount)}</div>
                </div>
              </div>
              <Mosaic items={g.pharmacies.map((p) => ({ id: String(p.profileId), growth: pharmacyGrowth(p), title: `№ ${p.number}` }))} />
              {g.falling > 0 ? (
                <span className="hs-tag down">{g.falling} {plural(g.falling, 'аптека падает', 'аптеки падают', 'аптек падают')} больше 5%</span>
              ) : (
                <span className="hs-tag up">Просадок нет</span>
              )}
            </>
          )
          return clickable ? (
            <button key={g.id} className="hs-glass hs-div" style={{ animation: `hs-rise .5s ${i * 50}ms both` }} onClick={() => openGroup(g)}>
              {body}
            </button>
          ) : (
            <div key={g.id} className="hs-glass hs-div">{body}</div>
          )
        })}
      </div>

      <section className="hs-glass hs-card" style={{ marginTop: 18 }}>
        <div className="hs-split">
          <div>
            <h3>Сильнее всего просели</h3>
            <div className="hs-bars">
              {worst.map((p, i) => (
                <button key={p.profileId} onClick={() => openPharmacy(p)} style={{ textAlign: 'left' }}>
                  <BarRow name={`№ ${p.number} · ${p.city}`} value={signed(pharmacyGrowth(p))} share={Math.abs(pharmacyGrowth(p) ?? 0) / maxDrop} growth={pharmacyGrowth(p)} delay={i * 50} />
                </button>
              ))}
              {worst.length === 0 && <p className="hs-muted">Ни одна аптека не просела</p>}
            </div>
          </div>
          <div>
            <h3>Лучше всего растут</h3>
            <div className="hs-bars">
              {best.map((p, i) => (
                <button key={p.profileId} onClick={() => openPharmacy(p)} style={{ textAlign: 'left' }}>
                  <BarRow name={`№ ${p.number} · ${p.city}`} value={signed(pharmacyGrowth(p))} share={(pharmacyGrowth(p) ?? 0) / maxRise} growth={pharmacyGrowth(p)} delay={i * 50} />
                </button>
              ))}
              {best.length === 0 && <p className="hs-muted">Роста пока нет</p>}
            </div>
          </div>
        </div>
        <p className="hs-muted" style={{ fontSize: 12, margin: '16px 0 0' }}>
          Выручка всех аптек: {compact(report.totals.amount)} ₸ · нажмите на аптеку, чтобы открыть её отчёт
        </p>
      </section>
    </>
  )
}
