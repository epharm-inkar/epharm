// «Отзывы» (example): reviews from 2GIS, Google, Instagram and the site in one feed. A division head or a manager answers
// right here (Sasha 17.12.2026: «сейчас у них нет доступа отвечать на отзыв, а так будет… просто покажем, что так может
// быть»). Nothing is sent anywhere: answering changes only this screen.

import { useMemo, useState } from 'react'
import { SOURCE_LABEL, draftReply, type DemoReview, type ReviewStatus } from '../demo'
import { plural } from '../format'

type Filter = 'all' | 'new' | 'answered'

function ago(h: number): string {
  if (h < 24) return `${h} ч назад`
  const d = Math.round(h / 24)
  return `${d} ${plural(d, 'день', 'дня', 'дней')} назад`
}

export function Voice({ initial }: { initial: DemoReview[] }) {
  const [list, setList] = useState(initial)
  const [filter, setFilter] = useState<Filter>('all')
  const [replying, setReplying] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [answers, setAnswers] = useState<Record<string, string>>({})

  const waiting = list.filter((r) => r.status === 'new').length
  const avg = list.length ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0
  const answered = list.filter((r) => r.answerHours != null)
  const avgAnswer = answered.length ? answered.reduce((s, r) => s + (r.answerHours ?? 0), 0) / answered.length : 0
  const topics = useMemo(() => {
    const m = new Map<string, number>()
    list.filter((r) => r.rating <= 3).forEach((r) => m.set(r.topic, (m.get(r.topic) ?? 0) + 1))
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
  }, [list])
  const shown = filter === 'all' ? list : filter === 'new' ? list.filter((r) => r.status === 'new') : list.filter((r) => r.status !== 'new')

  const set = (id: string, status: ReviewStatus, resolution = '') =>
    setList((prev) => prev.map((r) => (r.id === id ? { ...r, status, resolution: resolution || r.resolution, answerHours: r.answerHours ?? 0.5 } : r)))

  return (
    <>
      <section className="hs-section" style={{ marginTop: '1.6em' }}>
        <div className="hs-kpis">
          <div><b>{avg.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} ★</b><span>средняя оценка</span></div>
          <div><b className={waiting ? 'hs-down' : undefined}>{waiting}</b><span>ждут ответа</span></div>
          <div><b>{avgAnswer.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} ч</b><span>в среднем до ответа</span></div>
        </div>
        {topics.length > 0 && (
          <p className="hs-muted" style={{ marginTop: '1em' }}>
            Чаще всего жалуются: {topics.map(([t, n]) => `${t.toLowerCase()} (${n})`).join(', ')}
          </p>
        )}
      </section>

      <section className="hs-section">
        <div className="hs-row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ fontSize: '1.3em', fontWeight: 600 }}>Отзывы 2ГИС, Google, Instagram и сайта</h2>
          <div className="hs-seg" role="group" aria-label="Какие отзывы показать">
            <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Все</button>
            <button aria-pressed={filter === 'new'} onClick={() => setFilter('new')}>Ждут ответа</button>
            <button aria-pressed={filter === 'answered'} onClick={() => setFilter('answered')}>С ответом</button>
          </div>
        </div>
        {shown.length === 0 && <p className="hs-muted" style={{ marginTop: '1em' }}>Здесь пусто</p>}
        {shown.map((r) => (
          <article key={r.id} className="hs-review">
            <div className="hs-review-top">
              <b>{SOURCE_LABEL[r.source]}</b>
              <span className="hs-stars" aria-label={`${r.rating} из 5`}>
                {'★'.repeat(r.rating)}<s>{'★'.repeat(5 - r.rating)}</s>
              </span>
              <span className="hs-faint">
                Аптека № {r.pharmacy}{r.city ? `, ${r.city}` : ''} · {ago(r.hoursAgo)} · МАС {r.manager}
              </span>
            </div>
            <p>«{r.text}»</p>
            <p className="hs-faint">Тема по мнению ИИ: {r.topic.toLowerCase()}</p>
            {answers[r.id] && (
              <div className="hs-reply">
                <b>Ответ опубликован в {SOURCE_LABEL[r.source]}</b> <span className="hs-faint">(пример, никуда не отправлен)</span>
                <p style={{ marginTop: '0.3em' }}>{answers[r.id]}</p>
              </div>
            )}
            {!answers[r.id] && r.resolution && r.status === 'resolved' && <p className="hs-muted">Что сделали: {r.resolution}</p>}
            {replying === r.id ? (
              <form
                style={{ display: 'flex', flexDirection: 'column', gap: '0.6em' }}
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!text.trim()) return
                  setAnswers((a) => ({ ...a, [r.id]: text.trim() }))
                  set(r.id, 'resolved', 'Ответили покупателю')
                  setReplying(null)
                }}
              >
                <label className="hs-faint" htmlFor={`reply-${r.id}`}>ИИ предложил ответ, его можно поправить</label>
                <textarea id={`reply-${r.id}`} className="hs-textarea" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} autoFocus />
                <div className="hs-row">
                  <button className="hs-btn primary" type="submit" disabled={!text.trim()}>Опубликовать в {SOURCE_LABEL[r.source]}</button>
                  <button className="hs-btn" type="button" onClick={() => setReplying(null)}>Отмена</button>
                </div>
              </form>
            ) : (
              !answers[r.id] && (
                <div className="hs-row">
                  <button className="hs-btn" onClick={() => { setReplying(r.id); setText(draftReply(r)) }}>
                    Ответить
                  </button>
                  {r.status === 'new' && <button className="hs-btn" onClick={() => set(r.id, 'in_work')}>Передать МАС</button>}
                  {r.status === 'in_work' && <span className="hs-faint">У МАС в работе</span>}
                </div>
              )
            )}
          </article>
        ))}
      </section>
    </>
  )
}
