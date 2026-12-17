// «Прослушка» (example): a conversation read by the AI line by line, three scores, advice, the pharmacies.
// Demo examples only (demo.ts): nothing here is a real conversation.

import { useEffect, useState } from 'react'
import { DIALOG_COUNT, dialogAt, type DemoListening } from '../demo'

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

  const board = [...data.sessions].sort((a, b) => b.promo + b.upsell - (a.promo + a.upsell))

  return (
    <>
      <section className="hs-section" style={{ marginTop: '1.6em' }}>
        <div className="hs-kpis">
          <div><b>{data.scores.promo}%</b><span>разговоров с предложением промо</span></div>
          <div><b>{data.scores.upsell}%</b><span>с допродажей</span></div>
          <div><b>{data.scores.polite}%</b><span>вежливых</span></div>
        </div>
      </section>

      <section className="hs-section hs-grid2">
        <div>
          <span className="hs-live">Сейчас идёт разговор</span>
          <h2 style={{ fontSize: '1.2em', fontWeight: 600, margin: '0.3em 0 0.1em' }}>
            Аптека № {session?.pharmacy}{session?.city ? `, ${session.city}` : ''}
          </h2>
          <p className="hs-faint" style={{ marginBottom: '1em' }}>Фармацевт {session?.pharmacist}</p>
          <div className="hs-chat" aria-live="polite">
            {current.lines.slice(0, shown).map((l, i) => (
              <div key={`${dialog}-${i}`} className={`hs-line ${l.who}`}>
                <span className="hs-faint">{l.who === 'client' ? 'Покупатель' : 'Фармацевт'}</span>
                <div className="hs-bubble">{l.text}</div>
                {l.mark && <span className={`hs-mark ${l.mark.ok ? 'hs-up' : 'hs-down'}`}>{l.mark.ok ? '✓' : '✗'} {l.mark.note}</span>}
              </div>
            ))}
          </div>
          {shown > current.lines.length && (
            <p className="hs-reply" style={{ marginTop: '1em' }}>
              <b>Совет ИИ:</b> {current.advice}
            </p>
          )}
        </div>
        <div>
          <h2 style={{ fontSize: '1.2em', fontWeight: 600 }}>Что поправить</h2>
          <ol className="hs-points">
            {data.advice.map((a, i) => (
              <li key={i}>
                <i>{i + 1}</i>
                <p style={{ color: 'var(--ink)' }}>{a}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="hs-section">
        <h2>По аптекам</h2>
        <div className="hs-table-wrap">
          <table className="hs-table">
            <thead>
              <tr>
                <th>Аптека</th>
                <th>Предлагают промо</th>
                <th>Допродажа</th>
                <th>Вежливость</th>
              </tr>
            </thead>
            <tbody>
              {board.map((s) => (
                <tr key={s.pharmacy}>
                  <td>
                    <b>№ {s.pharmacy}</b>
                    <span className="hint">{[s.city, s.pharmacist].filter(Boolean).join(' · ')}</span>
                  </td>
                  <td className={s.promo < 40 ? 'hs-down' : undefined}>{s.promo}%</td>
                  <td>{s.upsell}%</td>
                  <td className={s.polite < 85 ? 'hs-warn' : undefined}>{s.polite}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}
