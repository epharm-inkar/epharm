// «Сегодня»: what the AI sees, three numbers, the network as a constellation and what to do today.

import { useMemo } from 'react'
import type { HelperBrief, HelperPharmacy, HelperReport } from '../api'
import { compact, dayLabel, growth, growthColor, money, plural, signed } from '../format'
import { clustersOf, groupsOf, type Group, type Section, sectionOfTab } from '../model'
import { Constellation } from '../viz/Constellation'
import { CountUp, Pulse } from '../viz/Bits'
import type { DemoListening, DemoReview } from '../demo'

const KIND: Record<string, { label: string; color: string; cls: string }> = {
  growth: { label: 'Рост', color: '#34e0a1', cls: 'up' },
  drop: { label: 'Просадка', color: '#ff5c70', cls: 'down' },
  gap: { label: 'Не хватает', color: '#ffc457', cls: 'warn' },
  promo: { label: 'Промо', color: '#a78bfa', cls: 'ai' },
  signal: { label: 'Отзывы', color: '#ffc457', cls: 'warn' },
  trend: { label: 'Тренд', color: '#6cc6ff', cls: '' },
}

interface Props {
  report: HelperReport
  brief: HelperBrief | undefined
  briefLoading: boolean
  reviews: DemoReview[]
  listening: DemoListening
  go: (s: Section) => void
  openGroup: (g: Group) => void
  openPharmacy: (p: HelperPharmacy) => void
}

export function Today({ report, brief, briefLoading, reviews, listening, go, openGroup, openPharmacy }: Props) {
  const t = report.totals
  const g = growth(t.amount, t.amountBefore)
  const groups = useMemo(() => groupsOf(report), [report])
  const clusters = useMemo(() => clustersOf(groups, openGroup, openPharmacy), [groups, openGroup, openPharmacy])
  const falling = report.pharmacies.filter((p) => (growth(p.figures.amount, p.figures.amountBefore) ?? 0) <= -5).length
  const growing = report.pharmacies.filter((p) => (growth(p.figures.amount, p.figures.amountBefore) ?? 0) >= 5).length
  const fresh = reviews.filter((r) => r.status === 'new').length
  const isAi = brief?.engine.startsWith('ai:')
  const kpis = [
    { label: 'Выручка', value: t.amount, before: t.amountBefore, fmt: money },
    { label: 'Чеков', value: t.receipts, before: t.receiptsBefore, fmt: compact },
    { label: 'Промо', value: t.promoAmount, before: t.promoAmountBefore, fmt: money },
  ]

  return (
    <>
      <div className="hs-grid hs-hero">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
          <section className="hs-glass hs-ai" aria-live="polite">
            <span className="hs-ai-tag">
              <span className="hs-orb" style={{ width: 14, height: 14 }} /> {isAi ? 'Разбор ИИ' : briefLoading ? 'ИИ читает данные…' : 'Главное за период'}
            </span>
            {brief ? (
              <p className="hs-ai-text">{brief.headline}</p>
            ) : (
              <div className="hs-skel" style={{ height: 64, marginTop: 14 }} />
            )}
            <div className="hs-kpis">
              {kpis.map((k) => {
                const kg = growth(k.value, k.before)
                return (
                  <div className="hs-kpi" key={k.label}>
                    <div className="hs-label">{k.label}</div>
                    <div className="hs-big"><CountUp value={k.value} format={k.fmt} /></div>
                    <small style={{ color: growthColor(kg) }}>{signed(kg)}</small>
                  </div>
                )
              })}
            </div>
          </section>
          <section className="hs-glass hs-card" style={{ flex: 1 }}>
            <div className="hs-row" style={{ marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>Пульс продаж</h3>
              <span className="hs-muted" style={{ fontSize: 13 }}>{dayLabel(report.from)} – {dayLabel(report.to)}</span>
            </div>
            <Pulse
              now={report.daily.map((d) => d.amount)}
              before={report.daily.map((d) => d.amountBefore)}
              labels={report.daily.map((d) => dayLabel(d.day))}
            />
          </section>
        </div>

        <section className="hs-glass hs-const">
          <div className="hs-const-title">
            <div>
              <div className="hs-label">{report.scope.role === 'pharmacy' ? 'Аптека' : 'Карта сети'}</div>
              {report.scope.role !== 'pharmacy' && (
                <div style={{ fontSize: 14, marginTop: 4, color: 'rgba(232,236,247,0.72)' }}>
                  <b className="hs-up">{growing}</b> растут · <b className="hs-down">{falling}</b> падают · из {report.pharmacies.length}
                </div>
              )}
            </div>
          </div>
          {report.scope.role === 'pharmacy' ? (
            <PharmacyFocus p={report.pharmacies[0]} />
          ) : (
            <Constellation center={{ title: report.scope.title, growth: g }} clusters={clusters} />
          )}
          <div className="hs-legend">падение <span /> рост</div>
        </section>
      </div>

      <h2 className="hs-label" style={{ margin: '34px 0 0' }}>Что сделать сегодня</h2>
      <div className="hs-grid hs-cols-3">
        {(brief?.findings ?? []).slice(0, 6).map((f, i) => {
          const k = KIND[f.kind] ?? KIND.trend
          return (
            <button key={i} className="hs-glass hs-find" style={{ animationDelay: `${i * 60}ms` }} onClick={() => go(sectionOfTab(f.tab))}>
              <span className={`hs-tag ${k.cls}`}>{k.label}</span>
              <b>{f.title}</b>
              <p>{f.text}</p>
              {f.action && <p style={{ color: 'var(--ink)' }}>→ {f.action}</p>}
              <span className="hs-go">Показать</span>
            </button>
          )
        })}
        {!brief && [0, 1, 2].map((i) => <div key={i} className="hs-skel" style={{ height: 150 }} />)}
      </div>

      <div className="hs-grid hs-cols-2">
        <button className="hs-glass hs-find" onClick={() => go('voice')}>
          <span className="hs-tag warn">Голос клиента</span>
          <b>{fresh} {plural(fresh, 'новый отзыв', 'новых отзыва', 'новых отзывов')} без ответа · средняя оценка {avgRating(reviews)}★</b>
          <p>2ГИС, Google, Instagram и сайт в одной ленте. Каждый отзыв уходит МАС, видно, кто и как решил.</p>
          <span className="hs-go">Открыть ленту</span>
        </button>
        <button className="hs-glass hs-find" onClick={() => go('listening')}>
          <span className="hs-live">В ЭФИРЕ</span>
          <b>Промо предлагают в {listening.scores.promo}% разговоров, вежливость {listening.scores.polite}%</b>
          <p>ИИ слушает разговоры у кассы и подсказывает, что фармацевт мог сказать лучше.</p>
          <span className="hs-go">Слушать</span>
        </button>
      </div>
    </>
  )
}

function avgRating(list: DemoReview[]): string {
  if (!list.length) return '—'
  return (list.reduce((s, r) => s + r.rating, 0) / list.length).toLocaleString('ru-RU', { maximumFractionDigits: 1 })
}

function PharmacyFocus({ p }: { p: HelperPharmacy | undefined }) {
  if (!p) return null
  const g = growth(p.figures.amount, p.figures.amountBefore)
  const facts = [
    { k: 'Выручка', v: money(p.figures.amount) },
    { k: 'Ходовых товаров нет', v: String(p.missing) },
    { k: 'Перестали продаваться', v: String(p.stopped) },
    { k: 'МАС', v: p.manager || '—' },
  ]
  return (
    <div style={{ display: 'grid', placeItems: 'center', gap: 18, padding: '90px 24px 70px', textAlign: 'center' }}>
      <div style={{ width: 180, height: 180, borderRadius: '50%', display: 'grid', placeItems: 'center', background: `radial-gradient(circle, ${growthColor(g)}55, transparent 70%)`, border: `2px solid ${growthColor(g)}` }}>
        <div>
          <div className="hs-big" style={{ color: growthColor(g) }}>{signed(g)}</div>
          <div className="hs-muted" style={{ fontSize: 13 }}>к прошлому периоду</div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, width: '100%', maxWidth: 420 }}>
        {facts.map((f) => (
          <div key={f.k} className="hs-kpi" style={{ textAlign: 'left' }}>
            <div className="hs-label">{f.k}</div>
            <b style={{ fontSize: 16 }}>{f.v}</b>
          </div>
        ))}
      </div>
    </div>
  )
}
