// «Голос клиента»: reviews from 2GIS, Google, Instagram and the site in one feed, each one handed to a manager.
// Demo examples (demo.ts); taking a review into work and closing it changes only this screen.

import { useMemo, useState } from 'react'
import { SOURCE_LABEL, type DemoReview, type ReviewSource, type ReviewStatus } from '../demo'
import { plural } from '../format'
import { BarRow } from '../viz/Bits'

const SOURCE_STYLE: Record<ReviewSource, { bg: string; fg: string; mark: string }> = {
  '2gis': { bg: '#1db93c', fg: '#fff', mark: '2Г' },
  google: { bg: '#fff', fg: '#3b6ef5', mark: 'G' },
  instagram: { bg: 'linear-gradient(45deg,#f9a33b,#e1306c,#7b3fe4)', fg: '#fff', mark: 'IG' },
  site: { bg: '#6cc6ff', fg: '#06223a', mark: 'ап' },
}
const STAGES: { id: ReviewStatus; title: string; color: string }[] = [
  { id: 'new', title: 'Новые', color: '#ff5c70' },
  { id: 'in_work', title: 'У МАС в работе', color: '#ffc457' },
  { id: 'resolved', title: 'Решены', color: '#34e0a1' },
]

function ago(h: number): string {
  if (h < 24) return `${h} ч назад`
  const d = Math.round(h / 24)
  return `${d} ${plural(d, 'день', 'дня', 'дней')} назад`
}

export function Voice({ initial }: { initial: DemoReview[] }) {
  const [list, setList] = useState(initial)
  const [filter, setFilter] = useState<ReviewStatus | 'all'>('all')
  const [closing, setClosing] = useState<string | null>(null)
  const [note, setNote] = useState('')

  const count = (s: ReviewStatus) => list.filter((r) => r.status === s).length
  const avg = list.length ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0
  const answered = list.filter((r) => r.answerHours != null)
  const avgAnswer = answered.length ? answered.reduce((s, r) => s + (r.answerHours ?? 0), 0) / answered.length : 0
  const topics = useMemo(() => {
    const m = new Map<string, number>()
    list.filter((r) => r.rating <= 3).forEach((r) => m.set(r.topic, (m.get(r.topic) ?? 0) + 1))
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  }, [list])
  const managers = useMemo(() => {
    const m = new Map<string, { n: number; h: number; open: number }>()
    list.forEach((r) => {
      const x = m.get(r.manager) ?? { n: 0, h: 0, open: 0 }
      m.set(r.manager, { n: x.n + 1, h: x.h + (r.answerHours ?? 48), open: x.open + (r.status === 'resolved' ? 0 : 1) })
    })
    return [...m.entries()].map(([name, x]) => ({ name, hours: x.h / x.n, open: x.open })).sort((a, b) => a.hours - b.hours).slice(0, 6)
  }, [list])
  const maxTopic = Math.max(1, ...topics.map((t) => t[1]))
  const maxHours = Math.max(1, ...managers.map((m) => m.hours))
  const shown = filter === 'all' ? list : list.filter((r) => r.status === filter)

  const update = (id: string, status: ReviewStatus, resolution = '') =>
    setList((prev) => prev.map((r) => (r.id === id ? { ...r, status, resolution, answerHours: r.answerHours ?? 0.5 } : r)))

  return (
    <>
      <div className="hs-grid hs-cols-4">
        {[
          { k: 'Средняя оценка', v: `${avg.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}★`, c: avg >= 4 ? 'var(--up)' : 'var(--warn)' },
          { k: 'Ждут ответа', v: String(count('new')), c: 'var(--down)' },
          { k: 'У МАС в работе', v: String(count('in_work')), c: 'var(--warn)' },
          { k: 'Среднее время ответа', v: `${avgAnswer.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} ч`, c: 'var(--sky)' },
        ].map((x) => (
          <div key={x.k} className="hs-glass hs-card">
            <div className="hs-label">{x.k}</div>
            <div className="hs-big" style={{ color: x.c, marginTop: 6 }}>{x.v}</div>
          </div>
        ))}
      </div>

      <section className="hs-glass hs-card" style={{ marginTop: 18 }}>
        <h3>Путь отзыва</h3>
        <div className="hs-flow">
          {STAGES.map((s) => (
            <button key={s.id} className="hs-stage" style={{ textAlign: 'left', outline: filter === s.id ? `2px solid ${s.color}` : undefined }} onClick={() => setFilter(filter === s.id ? 'all' : s.id)} aria-pressed={filter === s.id}>
              <div className="hs-label" style={{ color: s.color }}>{s.title}</div>
              <div className="hs-big" style={{ marginTop: 4 }}>{count(s.id)}</div>
              <div style={{ display: 'flex', gap: 4, marginTop: 10, flexWrap: 'wrap' }}>
                {list.filter((r) => r.status === s.id).map((r) => (
                  <i key={r.id} style={{ width: 8, height: 8, borderRadius: 4, background: s.color, boxShadow: `0 0 6px ${s.color}` }} />
                ))}
              </div>
            </button>
          ))}
        </div>
      </section>

      <div className="hs-grid hs-hero">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          <div className="hs-row">
            <h2 className="hs-label" style={{ margin: 0 }}>{filter === 'all' ? 'Все отзывы' : STAGES.find((s) => s.id === filter)?.title}</h2>
            {filter !== 'all' && <button className="hs-btn" onClick={() => setFilter('all')}>Показать все</button>}
          </div>
          {shown.map((r, i) => (
            <article key={r.id} className="hs-glass hs-review" style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                <span className="hs-src" style={{ background: SOURCE_STYLE[r.source].bg, color: SOURCE_STYLE[r.source].fg }}>{SOURCE_STYLE[r.source].mark}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b>Аптека № {r.pharmacy}{r.city ? `, ${r.city}` : ''}</b>
                  <div className="hs-muted" style={{ fontSize: 12 }}>{SOURCE_LABEL[r.source]} · {ago(r.hoursAgo)} · МАС {r.manager}</div>
                </div>
                <span style={{ color: r.rating >= 4 ? 'var(--up)' : r.rating === 3 ? 'var(--warn)' : 'var(--down)', fontWeight: 800, whiteSpace: 'nowrap' }}>
                  {'★'.repeat(r.rating)}<span style={{ opacity: 0.25 }}>{'★'.repeat(5 - r.rating)}</span>
                </span>
              </div>
              <p>«{r.text}»</p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="hs-tag ai">ИИ: {r.topic}</span>
                <span className="hs-steps">
                  <span className="on">Поступил</span><i className={r.status !== 'new' ? 'on' : ''} />
                  <span className={r.status !== 'new' ? 'on' : ''}>У МАС</span><i className={r.status === 'resolved' ? 'on' : ''} />
                  <span className={r.status === 'resolved' ? 'on' : ''}>Решён</span>
                </span>
              </div>
              {r.resolution && <div className="hs-kpi" style={{ fontSize: 14 }}><b className="hs-up">Что сделали:</b> {r.resolution}</div>}
              {r.status !== 'resolved' && closing !== r.id && (
                <div style={{ display: 'flex', gap: 8 }}>
                  {r.status === 'new' && <button className="hs-btn" onClick={() => update(r.id, 'in_work')}>Передать МАС</button>}
                  <button className="hs-btn" onClick={() => { setClosing(r.id); setNote('') }}>Отметить решённым</button>
                </div>
              )}
              {closing === r.id && (
                <form
                  style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!note.trim()) return
                    update(r.id, 'resolved', note.trim())
                    setClosing(null)
                  }}
                >
                  <input className="hs-input" style={{ flex: 1, minWidth: 200 }} autoFocus placeholder="Что сделали: позвонили клиенту, заменили товар" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
                  <button className="hs-btn primary" type="submit" disabled={!note.trim()}>Готово</button>
                  <button className="hs-btn" type="button" onClick={() => setClosing(null)}>Отмена</button>
                </form>
              )}
            </article>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, minWidth: 0 }}>
          <section className="hs-glass hs-card">
            <h3>На что жалуются</h3>
            <div className="hs-bars">
              {topics.map(([t, n], i) => (
                <BarRow key={t} name={t} value={String(n)} share={n / maxTopic} growth={-15} delay={i * 50} />
              ))}
            </div>
          </section>
          <section className="hs-glass hs-card">
            <h3>Как быстро отвечают МАС</h3>
            <div className="hs-bars">
              {managers.map((m, i) => (
                <BarRow key={m.name} name={`${m.name}${m.open ? ` · ${m.open} открыт.` : ''}`} value={`${m.hours.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} ч`} share={m.hours / maxHours} growth={m.hours <= 6 ? 15 : m.hours <= 20 ? 0 : -15} delay={i * 50} />
              ))}
            </div>
          </section>
          <section className="hs-glass hs-card">
            <h3>Источники</h3>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {(Object.keys(SOURCE_LABEL) as ReviewSource[]).map((s) => (
                <span key={s} className="hs-chip" style={{ cursor: 'default' }}>
                  <span className="hs-src" style={{ width: 22, height: 22, fontSize: 9, borderRadius: 7, background: SOURCE_STYLE[s].bg, color: SOURCE_STYLE[s].fg }}>{SOURCE_STYLE[s].mark}</span>
                  {SOURCE_LABEL[s]} · {list.filter((r) => r.source === s).length}
                </span>
              ))}
            </div>
          </section>
        </div>
      </div>
    </>
  )
}
