// «Прослушка»: pharmacies on air, a conversation read by the AI line by line, scores and advice. Demo examples.

import { useEffect, useState } from 'react'
import { DIALOG_COUNT, dialogAt, type DemoListening } from '../demo'
import { BarRow, Ring, Wave } from '../viz/Bits'

const LINE_MS = 1700

export function Listening({ data }: { data: DemoListening }) {
  const [dialog, setDialog] = useState(0)
  const [shown, setShown] = useState(1)
  const current = dialog === 0 ? { lines: data.dialog.lines, advice: data.dialog.advice } : dialogAt(dialog)
  const live = data.sessions.filter((s) => s.live)
  const session = live[dialog % Math.max(1, live.length)]

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(
      () => {
        if (reduce) {
          setShown(current.lines.length + 1)
          return
        }
        if (shown <= current.lines.length) setShown(shown + 1)
        else {
          setDialog((d) => (d + 1) % Math.max(DIALOG_COUNT, 1))
          setShown(1)
        }
      },
      shown > current.lines.length ? 6000 : LINE_MS,
    )
    return () => window.clearTimeout(timer)
  }, [shown, current.lines.length])

  const onAir = data.sessions.filter((s) => s.live).length
  const board = [...data.sessions].sort((a, b) => b.promo + b.upsell - (a.promo + a.upsell))

  return (
    <>
      <div className="hs-grid hs-hero">
        <section className="hs-glass hs-card" style={{ minWidth: 0 }}>
          <div className="hs-row" style={{ marginBottom: 16 }}>
            <div>
              <span className="hs-live">В ЭФИРЕ</span>
              <div style={{ fontWeight: 800, fontSize: 18, marginTop: 6 }}>
                Аптека № {session?.pharmacy}{session?.city ? `, ${session.city}` : ''}
              </div>
              <div className="hs-muted" style={{ fontSize: 13 }}>Фармацевт {session?.pharmacist} · касса 1</div>
            </div>
            <Wave live bars={18} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 300 }} aria-live="polite">
            {current.lines.slice(0, shown).map((l, i) => (
              <div key={`${dialog}-${i}`} className={`hs-line ${l.who}`}>
                <div className="hs-bubble">
                  <div className="hs-muted" style={{ fontSize: 11, fontWeight: 700, marginBottom: 2 }}>{l.who === 'client' ? 'Покупатель' : 'Фармацевт'}</div>
                  {l.text}
                </div>
                {l.mark && (
                  <span className="hs-mark" style={{ color: l.mark.ok ? 'var(--up)' : 'var(--down)' }}>
                    {l.mark.ok ? '✓' : '✕'} {l.mark.note}
                  </span>
                )}
              </div>
            ))}
            {shown > current.lines.length && (
              <div className="hs-kpi" style={{ borderColor: 'rgba(167,139,250,0.5)', animation: 'hs-rise .4s both' }}>
                <span className="hs-tag ai"><span className="hs-orb" style={{ width: 10, height: 10 }} /> Подсказка ИИ</span>
                <p style={{ margin: '8px 0 0', fontSize: 15, lineHeight: 1.45 }}>{current.advice}</p>
              </div>
            )}
          </div>
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
          <section className="hs-glass hs-card">
            <h3>Как говорят с покупателями</h3>
            <div style={{ display: 'flex', justifyContent: 'space-around', flexWrap: 'wrap', gap: 10 }}>
              <Ring value={data.scores.promo} label="Предлагают промо" color="#a78bfa" />
              <Ring value={data.scores.upsell} label="Допродажа" color="#6cc6ff" />
              <Ring value={data.scores.polite} label="Вежливость" color="#34e0a1" />
            </div>
          </section>
          <section className="hs-glass hs-card">
            <h3>Что поправить в первую очередь</h3>
            <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14, lineHeight: 1.45 }}>
              {data.advice.map((a) => <li key={a}>{a}</li>)}
            </ol>
          </section>
        </div>
      </div>

      <h2 className="hs-label" style={{ margin: '30px 0 0' }}>Сейчас слушаем {onAir} из {data.sessions.length} аптек</h2>
      <div className="hs-grid hs-cols-4">
        {data.sessions.map((s, i) => (
          <article key={`${s.pharmacy}-${i}`} className="hs-glass hs-card" style={{ padding: 16, animation: `hs-rise .5s ${i * 40}ms both` }}>
            <div className="hs-row">
              <b>№ {s.pharmacy}</b>
              {s.live ? <span className="hs-live">LIVE</span> : <span className="hs-muted" style={{ fontSize: 12 }}>пауза</span>}
            </div>
            <div className="hs-muted" style={{ fontSize: 12, margin: '2px 0 10px' }}>{s.city} · {s.pharmacist}</div>
            <Wave live={s.live} bars={26} />
            <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
              <span className={`hs-tag ${s.promo >= 50 ? 'up' : 'down'}`}>промо {s.promo}%</span>
              <span className={`hs-tag ${s.polite >= 85 ? 'up' : 'warn'}`}>вежл. {s.polite}%</span>
            </div>
          </article>
        ))}
      </div>

      <section className="hs-glass hs-card" style={{ marginTop: 18 }}>
        <h3>Лучшие фармацевты по скрипту</h3>
        <div className="hs-bars">
          {board.slice(0, 8).map((s, i) => (
            <BarRow key={`${s.pharmacy}-${i}`} name={`${i + 1}. ${s.pharmacist} · № ${s.pharmacy}`} value={`${Math.round((s.promo + s.upsell + s.polite) / 3)} баллов`} share={(s.promo + s.upsell + s.polite) / 300} growth={(s.promo + s.upsell) / 2 - 35} delay={i * 50} />
          ))}
        </div>
      </section>
    </>
  )
}
