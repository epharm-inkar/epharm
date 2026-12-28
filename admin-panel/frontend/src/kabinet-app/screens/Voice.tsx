// Complaints of the site's bot and reviews of 2GIS. A complaint is closed only with what was done about it.

import { useState } from 'react'
import { Columns3, List, ChartNoAxesColumn, Table2 } from 'lucide-react'
import { useParams, useSearchParams } from 'react-router-dom'
import {
  useComplaintChange, useComplaints, useOverview, useReviewDraft, useReviewReply, useReviews, useTasks,
  type Complaint, type Me, type Pharmacy, type Review, type View,
} from '../api'
import { ago, glue, percent, share, stars, when } from '../format'
import { placeOf } from '../groups'
import { Go, useParam, useSort } from '../nav'
import { Board, Compare, DataTable, Looks, Title, type Column } from '../parts'
import { problem } from '../session'
import { Empty, Failed, Sheet, Skeleton, Stars, Tabs, useTell } from '../ui'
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
      <Title help="voice">Отзывы и жалобы</Title>
      <Tabs label="Что показать" value={tab} pick={pick} options={[{ id: 'complaints', title: 'Жалобы', count: open }, { id: 'reviews', title: 'Отзывы 2ГИС' }, { id: 'rating', title: 'Рейтинг аптек' }]} />
      {tab === 'complaints' && <Complaints view={view} me={me} />}
      {tab === 'reviews' && <ReviewList view={view} me={me} />}
      {tab === 'rating' && <Ratings view={view} />}
    </>
  )
}

const LOOKS = ['list', 'board'] as const

function Complaints({ view, me }: { view: View; me: Me }) {
  const q = useComplaints(view)
  const [look, setLook] = useParam('look', LOOKS, 'list')
  const [sp, setSp] = useSearchParams()
  const state = sp.get('state') ?? 'open'
  if (q.isPending) return <Skeleton />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const is = (c: Complaint) => (state === 'open' ? c.signal.status !== 'resolved' : c.signal.status === state)
  const list = q.data.filter(is).sort((a, b) => Number(b.urgent) - Number(a.urgent))
  const n = (s: string) => q.data.filter((c) => c.signal.status === s).length
  const card = (c: Complaint) => ({ id: c.signal.id, to: `voice/${c.signal.id}`, urgent: c.urgent && c.signal.status !== 'resolved', title: c.signal.topic || 'Жалоба', text: `${placeName(c)}. ${c.signal.status === 'resolved' ? 'Закрыта' : `Ждёт ${ago(c.hours)}`}`, note: <span className="clip">{c.signal.text}</span> })
  const column = (s: string) => q.data.filter((c) => c.signal.status === s).sort((a, b) => Number(b.urgent) - Number(a.urgent)).map(card)
  return (
    <>
      {me.admin && !me.bridge && <p className="panel notice"><b>Новые жалобы из бота сюда пока не приходят.</b> Ниже те, что внесли раньше. Чтобы бот передавал их сам, нужен общий ключ бота и кабинета.</p>}
      <div className="tools">
        {look === 'list' && <Tabs label="Состояние" value={state} pick={(id) => setSp((p) => { p.set('state', id); return p }, { replace: true })} options={[
          { id: 'open', title: 'Открытые', count: n('new') + n('in_work') }, { id: 'new', title: 'Новые' }, { id: 'in_work', title: 'В работе' }, { id: 'resolved', title: 'Закрытые' },
        ]} />}
        <Looks value={look} pick={setLook} options={[{ id: 'list', title: 'Список', icon: List }, { id: 'board', title: 'По этапам', icon: Columns3 }]} />
      </div>
      {look === 'board' ? <Board columns={[
        { id: 'new', title: 'Новые', bad: true, none: 'Новых нет', cards: column('new') }, { id: 'in_work', title: 'В работе', none: 'Никто не взял', cards: column('in_work') }, { id: 'resolved', title: 'Закрыты', none: 'Пока ни одной', cards: column('resolved') },
      ]} /> : list.length ? <ul className="panel list">{list.map((c) => <ComplaintLine key={c.signal.id} c={c} />)}</ul> : (
        <Empty title={state === 'resolved' ? 'Закрытых жалоб пока нет' : 'Жалоб нет'}><p>Сюда попадает всё, на что покупатель пожаловался боту на сайте или в Instagram.</p></Empty>
      )}
    </>
  )
}

const placeName = (c: Complaint) => [c.signal.profileId ? `№ ${c.signal.profileId}` : '', c.signal.place].filter(Boolean).join(', ') || 'аптека не указана'

export function ComplaintLine({ c }: { c: Complaint }) {
  const s = c.signal
  return (
    <li className={c.urgent && s.status !== 'resolved' ? 'urgent' : ''}>
      <span>
        <b>{s.topic || 'Жалоба'}</b>
        <small>{placeName(c)}. {s.status === 'resolved' ? 'Закрыта' : `Ждёт ${ago(c.hours)}`}{s.status === 'in_work' ? ', в работе' : ''}</small>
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
          <textarea className="field" rows={6} value={draft.isPending ? 'Пишу черновик…' : text} disabled={draft.isPending} onChange={(e) => setText(e.target.value)} aria-label="Ответ покупателю" maxLength={3000} />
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

const RATING_LOOKS = ['table', 'compare'] as const

function Ratings({ view }: { view: View }) {
  const q = useOverview(view)
  const [sort, setSort] = useSort()
  const [look, setLook] = useParam('look', RATING_LOOKS, 'table')
  if (q.isPending) return <Skeleton />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const rows = q.data.pharmacies.filter((p) => p.rating).sort((a, b) => (a.rating?.rating ?? 9) - (b.rating?.rating ?? 9))
  const none = q.data.pharmacies.length - rows.length
  const rated = rows.filter((p) => p.rating?.rating != null)
  const mean = rated.reduce((a, p) => a + (p.rating?.rating ?? 0), 0) / Math.max(1, rated.length)
  const low = (v: number | null | undefined) => v != null && v < 3.5
  const columns: Column<Pharmacy>[] = [
    { id: 'rating', title: 'Рейтинг', first: 'asc', value: (p) => p.rating?.rating ?? null, show: (p) => <b className={low(p.rating?.rating) ? 'bad' : ''}>{stars(p.rating?.rating)}</b> },
    { id: 'count', title: 'Оценок', value: (p) => p.rating?.ratingsCount ?? 0, show: (p) => p.rating?.ratingsCount },
    { id: 'month', title: 'Плохих за месяц', label: 'За месяц', value: (p) => p.rating?.negativeMonth ?? 0, show: (p) => (p.rating?.reviewsMonth ? `${p.rating.negativeMonth} из ${p.rating.reviewsMonth}` : 'нет') },
    { id: 'year', title: 'Плохих за год', label: 'За год', value: (p) => share(p.rating?.negativeYear ?? 0, p.rating?.reviewsYear ?? 0), show: (p) => percent(share(p.rating?.negativeYear ?? 0, p.rating?.reviewsYear ?? 0)) },
    { id: 'manager', title: 'МАС', left: true, first: 'asc', value: (p) => p.manager || null, show: (p) => glue(p.manager) || '—' },
  ]
  return (
    <>
      <div className="tools">
        <p className="muted">{q.data.ratingsAt ? `Прочитано из 2ГИС ${when(q.data.ratingsAt)}. ` : ''}Сначала самые низкие.{none ? ` Без карточки в 2ГИС: ${none} апт.` : ''}</p>
        <Looks value={look} pick={setLook} options={[{ id: 'table', title: 'Таблица', icon: Table2 }, { id: 'compare', title: 'Сравнение', icon: ChartNoAxesColumn }]} />
      </div>
      <div className="panel">
        {look === 'compare' ? (
          <Compare average={{ value: mean, text: `В среднем ${stars(mean)}` }} bars={rated.map((p) => ({ id: p.profileId, title: `№ ${p.profileId}`, sub: placeOf(p), value: p.rating?.rating ?? 0, text: stars(p.rating?.rating), to: `pharmacy/${p.profileId}` }))} />
        ) : (
          <DataTable rows={rows} columns={columns} keyOf={(p) => p.profileId} to={(p) => `pharmacy/${p.profileId}`} sort={sort} setSort={setSort} empty="Карточек в 2ГИС не нашли"
            name={{ title: 'Аптека', value: (p) => p.profileId, show: (p) => <><b>№ {p.profileId}</b><small>{placeOf(p)}</small></> }} />
        )}
      </div>
    </>
  )
}
