// Complaints of the site's bot and reviews of 2GIS. A complaint is closed only with what was done about it.

import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import {
  useComplaintChange, useComplaints, useOverview, useReviewDraft, useReviewReply, useReviews, useTasks,
  type Complaint, type Me, type Review, type View,
} from '../api'
import { ago, percent, share, stars, when } from '../format'
import { placeOf } from '../groups'
import { Go } from '../nav'
import { problem } from '../session'
import { sortBy, type Sort } from '../sort'
import { Empty, Failed, Sheet, Skeleton, SortHead, Stars, Tabs, useTell } from '../ui'
import { TaskLine } from './Tasks'

const SOURCE: Record<string, string> = { site: 'чат на сайте', instagram: 'Instagram', bot: 'бот', '2gis': '2ГИС', google: 'Google' }
const STATE = { new: 'Новая', in_work: 'В работе', resolved: 'Закрыта' } as const
type Section = 'complaints' | 'reviews' | 'rating'

export function Voice({ view, me }: { view: View; me: Me }) {
  const [sp, setSp] = useSearchParams()
  const complaints = useComplaints(view)
  const tab: Section = sp.get('tab') === 'reviews' ? 'reviews' : sp.get('tab') === 'rating' ? 'rating' : 'complaints'
  const open = complaints.data?.filter((c) => c.signal.status !== 'resolved').length
  const pick = (id: Section) => setSp((p) => { p.set('tab', id); return p }, { replace: true })
  return (
    <>
      <h1>Отзывы и жалобы</h1>
      <Tabs label="Что показать" value={tab} pick={pick} options={[{ id: 'complaints', title: 'Жалобы', count: open }, { id: 'reviews', title: 'Отзывы 2ГИС' }, { id: 'rating', title: 'Рейтинг аптек' }]} />
      {tab === 'complaints' && <Complaints view={view} />}
      {tab === 'reviews' && <ReviewList view={view} me={me} />}
      {tab === 'rating' && <Ratings view={view} />}
    </>
  )
}

function Complaints({ view }: { view: View }) {
  const q = useComplaints(view)
  const [sp, setSp] = useSearchParams()
  const state = sp.get('state') ?? 'open'
  if (q.isPending) return <Skeleton />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const is = (c: Complaint) => (state === 'open' ? c.signal.status !== 'resolved' : c.signal.status === state)
  const list = q.data.filter(is).sort((a, b) => Number(b.urgent) - Number(a.urgent))
  const n = (s: string) => q.data.filter((c) => c.signal.status === s).length
  return (
    <>
      <div className="tools">
        <Tabs label="Состояние" value={state} pick={(id) => setSp((p) => { p.set('state', id); return p }, { replace: true })} options={[
          { id: 'open', title: 'Открытые', count: n('new') + n('in_work') }, { id: 'new', title: 'Новые' }, { id: 'in_work', title: 'В работе' }, { id: 'resolved', title: 'Закрытые' },
        ]} />
      </div>
      {list.length ? <ul className="list">{list.map((c) => <ComplaintLine key={c.signal.id} c={c} />)}</ul> : (
        <Empty title={state === 'resolved' ? 'Закрытых жалоб пока нет' : 'Жалоб нет'}><p>Сюда попадает всё, на что покупатель пожаловался боту на сайте или в Instagram.</p></Empty>
      )}
    </>
  )
}

export function ComplaintLine({ c }: { c: Complaint }) {
  const s = c.signal
  return (
    <li className={c.urgent && s.status !== 'resolved' ? 'urgent' : ''}>
      <span>
        <b>{s.topic || 'Жалоба'}</b>
        <small>{[s.profileId ? `№ ${s.profileId}` : '', s.place].filter(Boolean).join(', ') || 'аптека не указана'}. {s.status === 'resolved' ? 'Закрыта' : `Ждёт ${ago(c.hours)}`}{s.status === 'in_work' ? ', в работе' : ''}</small>
        <span className="clip">{s.text}</span>
      </span>
      <Go to={`voice/${s.id}`} className="btn" label={`Открыть жалобу: ${s.topic}`}>{s.status === 'new' ? 'Разобрать' : 'Открыть'}</Go>
    </li>
  )
}

export function ComplaintPage({ view }: { view: View }) {
  const { id } = useParams()
  const q = useComplaints(view)
  const tasks = useTasks(view)
  const change = useComplaintChange(view)
  const tell = useTell()
  const [closing, setClosing] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  if (q.isPending) return <Skeleton />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const c = q.data.find((x) => x.signal.id === id)
  if (!c) return <Empty title="Этой жалобы здесь нет"><p>Возможно, она у другого дивизиона.</p><Go to="voice" className="btn">Все жалобы</Go></Empty>
  const s = c.signal
  const mine = tasks.data?.filter((t) => t.signalId === s.id) ?? []

  const set = async (status: 'new' | 'in_work' | 'resolved', text?: string) => {
    try {
      await change.mutateAsync({ id: s.id, status, note: text })
      setClosing(false)
      setNote('')
      setError('')
      tell(status === 'resolved' ? 'Жалоба закрыта' : status === 'in_work' ? 'Взяли в работу' : 'Вернули в новые', status === 'in_work' && s.status === 'new' ? () => void set('new') : undefined)
    } catch (e) {
      setError(problem(e))
    }
  }
  return (
    <>
      <Go to="voice" className="link back">Все жалобы</Go>
      <h1>{s.topic || 'Жалоба'}</h1>
      <p className="muted lead">
        {s.profileId ? <Go to={`pharmacy/${s.profileId}`}>Аптека № {s.profileId}</Go> : 'Аптека не указана'}{s.place ? `, ${s.place}` : ''}. {c.manager ? `МАС ${c.manager} ` : ''}Пришла {when(s.receivedAt)}, {SOURCE[s.source] ?? s.source}.
      </p>
      {c.urgent && s.status !== 'resolved' && <p className="bad strong">Срочная: здоровье, срок годности или обращение в органы.</p>}
      <blockquote>{s.text}</blockquote>
      <p><b>{STATE[s.status]}</b>{s.status === 'resolved' && s.resolution ? `. ${s.resolution}` : ''}</p>
      {error && !closing && <p className="bad" role="alert">{error}</p>}
      {s.status !== 'resolved' ? (
        <div className="actions">
          {s.status === 'new' && <button className="btn main" disabled={change.isPending} onClick={() => void set('in_work')}>Взять в работу</button>}
          <button className={s.status === 'new' ? 'btn' : 'btn main'} onClick={() => setClosing(true)}>Закрыть жалобу</button>
          <Go to={`tasks/new?signal=${s.id}${s.profileId ? `&pharmacy=${s.profileId}` : ''}&title=${encodeURIComponent(`Разобрать жалобу: ${s.topic || 'покупатель недоволен'}`.slice(0, 160))}`} className="btn">Дать задание аптеке</Go>
        </div>
      ) : <button className="btn" disabled={change.isPending} onClick={() => void set('in_work', 'Открыли снова')}>Открыть снова</button>}
      {mine.length > 0 && <><h2>Задания по этой жалобе</h2><ul className="list">{mine.map((t) => <TaskLine key={t.id} t={t} />)}</ul></>}
      {s.history.length > 0 && (
        <><h2>Что было</h2><ul className="list plain">{[...s.history].reverse().map((h, i) => (
          <li key={i}><span><b>{STATE[h.status as keyof typeof STATE] ?? h.status}</b>{h.note && <small>{h.note}</small>}</span><span className="muted">{h.by}{h.at ? `, ${when(h.at)}` : ''}</span></li>
        ))}</ul></>
      )}
      {closing && (
        <Sheet title="Закрыть жалобу" close={() => setClosing(false)}>
          <label className="lab">Что сделали
            <textarea className="field" rows={4} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Например: поговорили с фармацевтом, покупателю вернули деньги" />
          </label>
          {error && <p className="bad" role="alert">{error}</p>}
          <div className="actions">
            <button className="btn main" disabled={!note.trim() || change.isPending} onClick={() => void set('resolved', note.trim())}>Закрыть</button>
            <button className="btn" onClick={() => setClosing(false)}>Отмена</button>
          </div>
        </Sheet>
      )}
    </>
  )
}

function ReviewList({ view, me }: { view: View; me: Me }) {
  const [sp, setSp] = useSearchParams()
  const filter = sp.get('reviews') ?? 'waiting'
  const q = useReviews(view, filter)
  if (q.isPending) return <Skeleton />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const d = q.data
  if (!d.status.connected && d.total === 0 && filter === 'waiting') {
    return (
      <Empty title="Тексты отзывов ещё не подключены">
        <p>{me.admin ? 'Их читает сервис отзывов 2ГИС на отдельном сервере. Нужен вход в него для кабинета, после этого отзывы и ответы появятся здесь.' : 'Подключаем сервис отзывов 2ГИС. Рейтинг аптек уже виден.'}</p>
        <button className="btn" onClick={() => setSp((p) => { p.set('tab', 'rating'); return p })}>Рейтинг аптек</button>
      </Empty>
    )
  }
  return (
    <>
      <div className="tools">
        <Tabs label="Какие отзывы" value={filter} pick={(id) => setSp((p) => { p.set('reviews', id); return p }, { replace: true })} options={[{ id: 'waiting', title: 'Ждут ответа', count: d.waiting }, { id: 'negative', title: 'Плохие' }, { id: 'all', title: 'Все' }]} />
      </div>
      {d.status.error && <p className="bad">Новые отзывы сейчас не читаются: {d.status.error}.</p>}
      {d.items.length === 0 ? <Empty title={filter === 'waiting' ? 'На все плохие отзывы ответили' : 'Отзывов нет'} /> : (
        <ul className="reviews">{d.items.map((r) => <ReviewCard key={`${r.id}${r.draft}`} r={r} view={view} me={me} />)}</ul>
      )}
      {d.total > d.items.length && <p className="muted">Показаны последние {d.items.length} из {d.total}.</p>}
    </>
  )
}

function ReviewCard({ r, view, me }: { r: Review; view: View; me: Me }) {
  const [text, setText] = useState(r.draft)
  const [writing, setWriting] = useState(Boolean(r.draft) && !r.answered)
  const [error, setError] = useState('')
  const draft = useReviewDraft(view)
  const reply = useReviewReply(view)
  const tell = useTell()
  const ask = async () => {
    setError('')
    setWriting(true)
    try {
      setText((await draft.mutateAsync(r.id)).draft)
    } catch (e) {
      setError(problem(e))
    }
  }
  const send = async () => {
    setError('')
    try {
      await reply.mutateAsync({ id: r.id, text })
      tell('Ответ опубликован в 2ГИС')
    } catch (e) {
      setError(problem(e))
    }
  }
  return (
    <li>
      <p className="review-head"><Stars value={r.rating} /> <b>{r.author || 'Без имени'}</b> <span className="muted">{when(r.createdAt)}</span></p>
      <p className="muted">{r.profileId ? <Go to={`pharmacy/${r.profileId}`}>№ {r.profileId}</Go> : ''} {r.place}{r.manager ? `, МАС ${r.manager}` : ''}</p>
      <p className="review-text">{r.text || 'Только оценка, без текста.'}</p>
      {r.answered && r.answer && <p className="answer"><b>Наш ответ.</b> {r.answer}</p>}
      {!r.answered && writing && (
        <>
          <textarea className="field" rows={4} value={draft.isPending ? 'Пишу черновик…' : text} disabled={draft.isPending} onChange={(e) => setText(e.target.value)} aria-label="Ответ покупателю" maxLength={3000} />
          {!me.delivery && <p className="muted">Тестовый режим: ответ в 2ГИС пока не уйдёт.</p>}
        </>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="actions">
        {!r.answered && r.canReply && (writing
          ? <><button className="btn main" disabled={!me.delivery || text.trim().length < 2 || reply.isPending || draft.isPending} onClick={() => void send()}>Опубликовать ответ</button><button className="btn" disabled={draft.isPending} onClick={() => void ask()}>Другой черновик</button></>
          : <button className="btn main" onClick={() => void ask()}>Подготовить ответ</button>)}
        {r.profileId && r.rating <= 2 && <Go to={`tasks/new?pharmacy=${r.profileId}&title=${encodeURIComponent('Разобрать отзыв в 2ГИС')}&body=${encodeURIComponent(r.text.slice(0, 600))}`} className="btn">Дать задание аптеке</Go>}
        <a className="link" href={r.url} target="_blank" rel="noreferrer">Открыть в 2ГИС</a>
      </div>
    </li>
  )
}

function Ratings({ view }: { view: View }) {
  const q = useOverview(view)
  const [sort, setSort] = useState<Sort>({ key: 'rating', dir: 'asc' })
  if (q.isPending) return <Skeleton />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const with2gis = q.data.pharmacies.filter((p) => p.rating)
  const none = q.data.pharmacies.length - with2gis.length
  const rows = sortBy(with2gis, sort, (p, k) => {
    const r = p.rating!
    if (k === 'title') return p.profileId
    if (k === 'rating') return r.rating
    if (k === 'count') return r.ratingsCount
    if (k === 'month') return r.negativeMonth
    return share(r.negativeYear, r.reviewsYear)
  })
  return (
    <>
      <p className="muted">{q.data.ratingsAt ? `Данные 2ГИС прочитаны ${when(q.data.ratingsAt)}. ` : ''}Плохой отзыв: 1–2 звезды.{none ? ` Карточку в 2ГИС не нашли у ${none} апт.` : ''}</p>
      {rows.length === 0 ? <Empty title="Карточек в 2ГИС не нашли" /> : (
        <div className="table-box"><table className="table">
          <thead><tr>
            <SortHead id="title" sort={sort} set={setSort} first="asc">Аптека</SortHead>
            <SortHead id="rating" sort={sort} set={setSort} first="asc" className="r">Рейтинг</SortHead>
            <SortHead id="count" sort={sort} set={setSort} className="r">Оценок</SortHead>
            <SortHead id="month" sort={sort} set={setSort} className="r">Плохих за месяц</SortHead>
            <SortHead id="year" sort={sort} set={setSort} className="r">Плохих за год</SortHead>
          </tr></thead>
          <tbody>{rows.map((p) => {
            const r = p.rating!
            return (
              <tr key={p.profileId}>
                <th scope="row"><Go to={`pharmacy/${p.profileId}`} className="cell-link"><b>№ {p.profileId}</b><small>{placeOf(p)}{p.manager ? `. ${p.manager}` : ''}</small></Go></th>
                <td className={`r num ${r.rating !== null && r.rating < 3.5 ? 'bad' : ''}`} data-label="Рейтинг">{stars(r.rating)}</td>
                <td className="r num" data-label="Оценок">{r.ratingsCount}</td>
                <td className="r num" data-label="Плохих за месяц">{r.reviewsMonth ? `${r.negativeMonth} из ${r.reviewsMonth}` : '—'}</td>
                <td className="r num" data-label="Плохих за год">{percent(share(r.negativeYear, r.reviewsYear))}</td>
              </tr>
            )
          })}</tbody>
        </table></div>
      )}
    </>
  )
}
