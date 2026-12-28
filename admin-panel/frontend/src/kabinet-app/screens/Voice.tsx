// Complaints of the site's bot and reviews of 2GIS. A complaint is closed only with what was done about it.

import { useState } from 'react'
import { Columns3, List, ChartNoAxesColumn, Table2, Users } from 'lucide-react'
import { useParams, useSearchParams } from 'react-router-dom'
import {
  useComplaintChange, useComplaints, useOverview, usePeople, useReviewDispute, useReviewDraft, useReviewReply, useReviews, useShow, useTasks,
  type Complaint, type Me, type People, type Pharmacy, type Place, type Review, type Reviews, type View,
} from '../api'
import { DUTY_TITLE, DUTY_TO, dutyOf, type DutyRole } from '../duty'
import { Disputed, DisputeSheet } from './Dispute'
import { isExample } from '../example/base'
import { ago, count, glue, percent, plural, share, stars, when } from '../format'
import { placeOf } from '../groups'
import { groupBy, LEVEL_TITLE, levelsOf, type Group } from '../levels'
import { Go, useParam, useSort } from '../nav'
import { AllButton, Board, Compare, DataTable, Looks, Title, useAll, type Column } from '../parts'
import { problem } from '../session'
import { Empty, Failed, Sheet, Skeleton, Stars, Tabs, useTell } from '../ui'
import { TaskLine } from './Tasks'

const SOURCE: Record<string, string> = { site: 'чат на сайте', instagram: 'Instagram', bot: 'бот', '2gis': '2ГИС', google: 'Google' }
const STATE = { new: 'Новая', in_work: 'В работе', resolved: 'Закрыта' } as const
type Section = 'complaints' | 'reviews' | 'rating'

export function Voice({ view, me }: { view: View; me: Me }) {
  const [sp, setSp] = useSearchParams()
  const complaints = useComplaints(view)
  const show = useShow()
  const tab: Section = sp.get('tab') === 'reviews' ? 'reviews' : sp.get('tab') === 'rating' ? 'rating' : 'complaints'
  const open = complaints.data?.filter((c) => c.signal.status !== 'resolved').length
  const pick = (id: Section) => setSp((p) => { p.set('tab', id); return p }, { replace: true })
  return (
    <>
      <Title help="voice" example={show.on && tab !== 'rating'}>Отзывы и жалобы</Title>
      <Tabs label="Что показать" value={tab} pick={pick} options={[{ id: 'complaints', title: 'Жалобы', count: open }, { id: 'reviews', title: 'Отзывы 2ГИС' }, { id: 'rating', title: 'Рейтинг аптек' }]} />
      {tab === 'complaints' && <Complaints view={view} me={me} />}
      {tab === 'reviews' && <ReviewList view={view} me={me} />}
      {tab === 'rating' && <Ratings view={view} />}
    </>
  )
}

const LOOKS = ['list', 'board', 'people'] as const
const WHOSE = ['all', 'manager', 'division', 'director'] as const

function Complaints({ view, me }: { view: View; me: Me }) {
  const q = useComplaints(view)
  const people = usePeople()
  const show = useShow()
  const [look, setLook] = useParam('look', LOOKS, 'list')
  const [whose, setWhose] = useParam('whose', WHOSE, 'all')
  const [sort, setSort] = useSort()
  const [sp, setSp] = useSearchParams()
  const state = sp.get('state') ?? 'open'
  if (q.isPending) return <Skeleton />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const first = (a: Complaint, b: Complaint) => Number(b.urgent) - Number(a.urgent) || b.hours - a.hours
  const is = (c: Complaint) => (state === 'open' ? c.signal.status !== 'resolved' : c.signal.status === state)
  const turn = (c: Complaint) => dutyOf(c, people.data).now?.role
  const inState = q.data.filter(is)
  const list = inState.filter((c) => whose === 'all' || turn(c) === whose).sort(first)
  const n = (s: string) => q.data.filter((c) => c.signal.status === s).length
  const card = (c: Complaint) => ({ id: c.signal.id, to: `voice/${c.signal.id}`, urgent: c.urgent && c.signal.status !== 'resolved', title: c.signal.topic || 'Жалоба', text: `${placeName(c)}. ${c.signal.status === 'resolved' ? 'Закрыта' : `Ждёт ${ago(c.hours)}`}`, note: <small>{c.signal.status === 'resolved' ? <span className="clip">{c.signal.resolution}</span> : <Turn c={c} people={people.data} />}</small> })
  const column = (s: string) => q.data.filter((c) => c.signal.status === s).sort(first).map(card)
  return (
    <>
      {me.admin && !me.bridge && !show.on && <p className="panel notice"><b>Новые жалобы из бота сюда пока не приходят.</b> Ниже те, что внесли раньше. Чтобы бот передавал их сам, нужен общий ключ бота и кабинета.</p>}
      <p className="muted ladder">Сначала разбирает <b>МАС</b> аптеки. Не закрыл за сутки: подключается <b>дивизионер</b>, за двое суток: <b>директор</b>. Срочную сразу видят МАС и дивизионер, через 3 часа без ответа директор.</p>
      <div className="tools">
        {look === 'list' && <Tabs label="Состояние" value={state} pick={(id) => setSp((p) => { p.set('state', id); return p }, { replace: true })} options={[
          { id: 'open', title: 'Открытые', count: n('new') + n('in_work') }, { id: 'new', title: 'Новые', count: n('new') }, { id: 'in_work', title: 'В работе', count: n('in_work') }, { id: 'resolved', title: 'Закрытые' },
        ]} />}
        {look === 'list' && state !== 'resolved' && <label className="pick">Чья очередь
          <select className="field" value={whose} onChange={(e) => setWhose(e.target.value as (typeof WHOSE)[number])}>
            <option value="all">все</option>
            {(['manager', 'division', 'director'] as DutyRole[]).map((d) => <option key={d} value={d}>{DUTY_TITLE[d]}: {inState.filter((c) => turn(c) === d).length}</option>)}
          </select>
        </label>}
        <Looks value={look} pick={setLook} options={[{ id: 'list', title: 'Список', icon: List }, { id: 'board', title: 'По этапам', icon: Columns3 }, { id: 'people', title: 'По людям', icon: Users }]} />
      </div>
      {look === 'people' ? <ByPeople list={q.data} view={view} places={people.data?.pharmacies ?? []} /> : look === 'board' ? <Board columns={[
        { id: 'new', title: 'Новые', bad: true, none: 'Новых нет', cards: column('new') }, { id: 'in_work', title: 'В работе', none: 'Никто не взял', cards: column('in_work') }, { id: 'resolved', title: 'Закрыты', none: 'Пока ни одной', cards: column('resolved') },
      ]} /> : list.length ? (
        <div className="panel"><DataTable
          rows={list} columns={complaintColumns(people.data, state === 'resolved')} keyOf={(c) => c.signal.id} to={(c) => `voice/${c.signal.id}`} sort={sort} setSort={setSort}
          name={{ title: 'Жалоба', value: (c) => c.signal.topic, show: (c) => <><b className={c.urgent && c.signal.status !== 'resolved' ? 'bad' : ''}>{c.signal.topic || 'Жалоба'}{c.urgent && c.signal.status !== 'resolved' ? ', срочная' : ''}</b><small className="clip">{c.signal.text}</small></> }}
        /></div>
      ) : (
        <Empty title={state === 'resolved' ? 'Закрытых жалоб пока нет' : 'Жалоб нет'}><p>Сюда попадает всё, на что покупатель пожаловался боту на сайте или в Instagram.</p></Empty>
      )}
    </>
  )
}

const headName = (c: Complaint, people?: People) => (c.division === null ? '' : people?.divisions.find((d) => d.number === c.division)?.director || `дивизион ${c.division}`)

function complaintColumns(people: People | undefined, closed: boolean): Column<Complaint>[] {
  return [
    { id: 'place', title: 'Аптека', left: true, value: (c) => c.signal.profileId, show: (c) => (c.signal.profileId ? <span className="two-lines">№ {c.signal.profileId}<small>{c.signal.place.split(',')[0]}</small></span> : 'не указана') },
    { id: 'manager', title: 'МАС', left: true, first: 'asc', value: (c) => c.manager || null, show: (c) => glue(c.manager) || '—' },
    { id: 'division', title: 'Дивизионер', left: true, first: 'asc', value: (c) => headName(c, people) || null, show: (c) => headName(c, people) || '—' },
    { id: 'pharmacist', title: 'Кто был на кассе', label: 'На кассе', left: true, first: 'asc', value: (c) => c.pharmacist ?? null, show: (c) => c.pharmacist ?? '—' },
    ...(closed ? [{ id: 'done', title: 'Что сделали', left: true, value: (c: Complaint) => c.signal.resolution, show: (c: Complaint) => <span className="clip">{c.signal.resolution || '—'}</span> }] : [
      { id: 'turn', title: 'Сейчас разбирает', label: 'Разбирает', left: true, value: (c: Complaint) => dutyOf(c, people).now?.from ?? null, show: (c: Complaint) => <Turn c={c} people={people} /> },
      { id: 'hours', title: 'Ждёт', value: (c: Complaint) => c.hours, show: (c: Complaint) => <span className={c.hours >= 24 ? 'bad' : ''}>{ago(c.hours)}</span> },
    ]),
  ]
}

/** Whose turn it is and when the next one joins. */
function Turn({ c, people }: { c: Complaint; people?: People }) {
  const d = dutyOf(c, people)
  if (!d.now) return null
  return <span className="two-lines"><span><i className={`turn ${d.now.role}`} />{DUTY_TITLE[d.now.role]}{c.signal.status === 'in_work' ? ', в работе' : ''}</span>{d.next && <small>{ago(d.next.hours)}, потом {DUTY_TO[d.next.step.role]}</small>}</span>
}

type Told = Place & { c: Complaint }
function ByPeople({ list, view, places }: { list: Complaint[]; view: View; places: Place[] }) {
  const levels = levelsOf(view)
  const [by, setBy] = useParam('by', levels, levels[0])
  const [sort, setSort] = useSort()
  const at = new Map(places.map((p) => [p.profileId, p]))
  const told = list.flatMap((c): Told[] => { const p = at.get(c.signal.profileId ?? 0); return p ? [{ ...p, c }] : [] })
  const n = (g: Group<Told>, is: (c: Complaint) => boolean) => g.list.filter((x) => is(x.c)).length
  const open = (c: Complaint) => c.signal.status !== 'resolved'
  const figure = (id: string, title: string, is: (c: Complaint) => boolean, bad?: boolean): Column<Group<Told>> => ({ id, title, value: (g) => n(g, is), show: (g) => { const v = n(g, is); return <span className={bad && v ? 'bad' : ''}>{v}</span> }, none: (g) => !n(g, is) })
  const rows = groupBy(told, by).sort((a, b) => n(b, open) - n(a, open))
  return (
    <>
      {levels.length > 1 && <Tabs label="По кому" value={by} pick={setBy} options={levels.map((l) => ({ id: l, title: LEVEL_TITLE[l] }))} />}
      <div className="panel"><DataTable
        rows={rows} keyOf={(g) => g.id} to={(g) => (by === 'pharmacy' ? g.to : `voice${g.to}`)} sort={sort} setSort={setSort} empty="Жалоб нет"
        columns={[
          figure('open', 'Открытые', open), figure('urgent', 'Срочные', (c) => open(c) && c.urgent, true), figure('new', 'Никто не взял', (c) => c.signal.status === 'new'),
          figure('long', 'Дольше суток', (c) => open(c) && c.hours >= 24, true), figure('done', 'Закрыли', (c) => !open(c)),
        ]}
        name={{ title: by === 'pharmacy' ? 'Аптека' : 'Кто', value: (g) => g.title, show: (g) => <><b>{g.title}</b><small>{g.sub}</small></> }}
      /></div>
    </>
  )
}

/** Everyone who answers for the pharmacy, with the hour each of them joins. */
function Chain({ c, people }: { c: Complaint; people?: People }) {
  const d = dutyOf(c, people)
  return (
    <ol className="chain" aria-label="Кто отвечает">
      <li><small>Был на кассе</small><b>{c.pharmacist ?? 'не указан'}</b><span>объясняет, что случилось</span></li>
      {d.steps.map((s, i) => {
        const now = d.now === s
        const told = c.hours >= s.from
        const before = d.now !== null && i < d.steps.indexOf(d.now)
        return (
          <li key={s.role} className={now ? 'now' : ''} aria-current={now ? 'step' : undefined}>
            <small>{DUTY_TITLE[s.role]}</small><b>{glue(s.name)}</b>
            <span>{c.signal.status === 'resolved' ? (s.role === 'manager' ? 'отвечает за аптеку' : 'помощь не понадобилась') : now ? (c.signal.status === 'in_work' ? 'разбирает сейчас' : 'должен взять сейчас') : before ? 'не закрыл вовремя' : told ? (s.role === 'director' ? 'пока не нужен: жалобу взяли' : 'уже знает') : `подключится через ${ago(Math.max(1, Math.ceil(s.from - c.hours)))}`}</span>
          </li>
        )
      })}
    </ol>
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
  const people = usePeople()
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
      <Title help="voice" example={isExample(s.id)}>{s.topic || 'Жалоба'}</Title>
      <p className="muted lead">
        {s.profileId ? <Go to={`pharmacy/${s.profileId}`}>Аптека № {s.profileId}</Go> : 'Аптека не указана'}{s.place ? `, ${s.place}` : ''}. Пришла {when(s.receivedAt)}, {SOURCE[s.source] ?? s.source}.
      </p>
      {c.urgent && s.status !== 'resolved' && <p className="bad strong">Срочная: здоровье, срок годности или обращение в органы.</p>}
      <Chain c={c} people={people.data} />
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
  const all = useAll(q.data?.items.length ?? 0, 20)
  const topic = sp.get('topic') ?? ''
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
  const items = topic ? d.items.filter((r) => r.topics.includes(topic)) : d.items
  return (
    <>
      {d.summary && <Summary s={d.summary} topic={topic} pick={(t) => setSp((p) => { if (t) { p.set('topic', t); p.set('reviews', 'negative') } else p.delete('topic'); return p }, { replace: true })} />}
      <div className="tools">
        <Tabs label="Какие отзывы" value={filter} pick={(id) => setSp((p) => { p.set('reviews', id); p.delete('topic'); return p }, { replace: true })} options={[{ id: 'waiting', title: 'Ждут ответа', count: d.waiting }, { id: 'negative', title: 'Плохие' }, { id: 'all', title: 'Все' }]} />
      </div>
      {d.status.error && <p className="bad">Новые отзывы сейчас не читаются: {d.status.error}.</p>}
      {items.length === 0 ? <Empty title={filter === 'waiting' ? 'На все плохие отзывы ответили' : 'Отзывов нет'} /> : (
        <ul className="reviews">{items.slice(0, all.n).map((r) => <ReviewCard key={`${r.id}${r.draft}`} r={r} view={view} me={me} />)}</ul>
      )}
      <AllButton all={all} total={items.length} />
      {d.total > d.items.length && <p className="muted">Показаны последние {d.items.length} из {d.total}.</p>}
    </>
  )
}

function Summary({ s, topic, pick }: { s: NonNullable<Reviews['summary']>; topic: string; pick: (topic: string) => void }) {
  const top = Math.max(1, ...s.topics.map((t) => t.count))
  return (
    <section className="panel review-sum" aria-label="Отзывы за месяц">
      <ul className="facts">
        <li><span><span>Отзывов за месяц</span><b>{count(s.month)}</b><small>плохих {count(s.bad)}</small></span></li>
        <li><span><span>Ответили на плохие</span><b>{percent(share(s.answered, s.bad))}</b><small>{count(s.answered)} из {count(s.bad)}, обычно за {s.answerHours} часов</small></span></li>
      </ul>
      <div>
        <h3>На что жалуются</h3>
        <ul className="topics">{s.topics.map((t) => (
          <li key={t.title}><button aria-pressed={topic === t.title} onClick={() => pick(topic === t.title ? '' : t.title)}><span>{t.title}</span><i style={{ width: `${(t.count / top) * 100}%` }} /><b className="num">{t.count}</b></button></li>
        ))}</ul>
      </div>
    </section>
  )
}

function ReviewCard({ r, view, me }: { r: Review; view: View; me: Me }) {
  const [text, setText] = useState(r.draft)
  const [writing, setWriting] = useState(Boolean(r.draft) && !r.answered)
  const [error, setError] = useState('')
  const [disputing, setDisputing] = useState(false)
  const dispute = useReviewDispute()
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
      tell(isExample(r.id) ? 'Ответ сохранён в примере, в 2ГИС ничего не ушло' : 'Ответ опубликован в 2ГИС')
    } catch (e) {
      setError(problem(e))
    }
  }
  return (
    <li>
      <p className="review-head"><Stars value={r.rating} /> <b>{r.author || 'Без имени'}</b> <span className="muted">{when(r.createdAt)}</span></p>
      <p className="muted">{r.profileId ? <Go to={`pharmacy/${r.profileId}`}>№ {r.profileId}</Go> : ''} {r.place}{r.manager ? `. Отвечает МАС ${r.manager}` : ''}</p>
      <p className="review-text">{r.text || 'Только оценка, без текста.'}</p>
      {r.answered && r.answer && <p className="answer"><b>Наш ответ.</b> {r.answer}</p>}
      {r.disputed && <Disputed reason={r.disputed} />}
      {!r.answered && writing && (
        <>
          <textarea className="field" rows={6} value={draft.isPending ? 'Пишу черновик…' : text} disabled={draft.isPending} onChange={(e) => setText(e.target.value)} aria-label="Ответ покупателю" maxLength={3000} />
          {!me.delivery && !isExample(r.id) && <p className="muted">Тестовый режим: ответ в 2ГИС пока не уйдёт.</p>}
        </>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="actions">
        {!r.answered && r.canReply && (writing
          ? <><button className="btn main" disabled={(!me.delivery && !isExample(r.id)) || text.trim().length < 2 || reply.isPending || draft.isPending} onClick={() => void send()}>Опубликовать ответ</button><button className="btn" disabled={draft.isPending} onClick={() => void ask()}>Другой черновик</button></>
          : <button className="btn main" onClick={() => void ask()}>Подготовить ответ</button>)}
        {r.profileId && r.rating <= 2 && <Go to={`tasks/new?pharmacy=${r.profileId}&title=${encodeURIComponent('Разобрать отзыв в 2ГИС')}&body=${encodeURIComponent(r.text.slice(0, 600))}`} className="btn">Дать задание аптеке</Go>}
        {isExample(r.id) && r.rating <= 2 && !r.disputed && <button className="btn" onClick={() => setDisputing(true)}>Оспорить</button>}
        {r.url && <a className="link" href={r.url} target="_blank" rel="noreferrer">Открыть в 2ГИС</a>}
      </div>
      {disputing && <DisputeSheet r={r} close={() => setDisputing(false)} send={(reason) => { dispute.mutate({ id: r.id, reason }); setDisputing(false); tell('Отмечено в примере, в 2ГИС ничего не ушло') }} />}
    </li>
  )
}

const RATING_LOOKS = ['table', 'compare'] as const

function Ratings({ view }: { view: View }) {
  const q = useOverview(view)
  const [sort, setSort] = useSort()
  const [look, setLook] = useParam('look', RATING_LOOKS, 'table')
  const levels = levelsOf(view)
  const [by, setBy] = useParam('by', levels, levels[0])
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
        {levels.length > 1 && <Tabs label="По кому" value={by} pick={setBy} options={levels.map((l) => ({ id: l, title: LEVEL_TITLE[l] }))} />}
        <p className="muted">{q.data.ratingsAt ? `Прочитано из 2ГИС ${when(q.data.ratingsAt)}. ` : ''}Сначала самые низкие.{none ? ` Без карточки: ${none} апт.` : ''}</p>
        <Looks value={look} pick={setLook} options={[{ id: 'table', title: 'Таблица', icon: Table2 }, { id: 'compare', title: 'Сравнение', icon: ChartNoAxesColumn }]} />
      </div>
      <div className="panel">
        {by !== 'pharmacy' ? <RatingGroups groups={groupBy(rows, by)} look={look} mean={mean} /> : look === 'compare' ? (
          <Compare average={{ value: mean, text: `В среднем ${stars(mean)}` }} bars={rated.map((p) => ({ id: p.profileId, title: `№ ${p.profileId}`, sub: placeOf(p), value: p.rating?.rating ?? 0, text: stars(p.rating?.rating), to: `pharmacy/${p.profileId}` }))} />
        ) : (
          <DataTable rows={rows} columns={columns} keyOf={(p) => p.profileId} to={(p) => `pharmacy/${p.profileId}`} sort={sort} setSort={setSort} empty="Карточек в 2ГИС не нашли"
            name={{ title: 'Аптека', value: (p) => p.profileId, show: (p) => <><b>№ {p.profileId}</b><small>{placeOf(p)}</small></> }} />
        )}
      </div>
    </>
  )
}

function RatingGroups({ groups, look, mean }: { groups: Group<Pharmacy>[]; look: (typeof RATING_LOOKS)[number]; mean: number }) {
  const [sort, setSort] = useSort()
  const add = (g: Group<Pharmacy>, pick: (r: NonNullable<Pharmacy['rating']>) => number) => g.list.reduce((a, p) => a + (p.rating ? pick(p.rating) : 0), 0)
  const rating = (g: Group<Pharmacy>) => { const rated = g.list.filter((p) => p.rating?.rating != null); return rated.length ? add({ ...g, list: rated }, (r) => r.rating ?? 0) / rated.length : null }
  const low = (g: Group<Pharmacy>) => g.list.filter((p) => p.rating?.rating != null && p.rating.rating < 3.5).length
  const rows = [...groups].sort((a, b) => (rating(a) ?? 9) - (rating(b) ?? 9))
  const to = (g: Group<Pharmacy>) => `voice?tab=rating${g.to.replace('?', '&')}`
  if (look === 'compare') return <Compare average={{ value: mean, text: `В среднем ${stars(mean)}` }} bars={[...rows].reverse().map((g) => ({ id: g.id, title: g.title, sub: g.sub, value: rating(g), text: stars(rating(g)), to: to(g) }))} />
  const columns: Column<Group<Pharmacy>>[] = [
    { id: 'rating', title: 'Рейтинг', first: 'asc', value: rating, show: (g) => <b>{stars(rating(g))}</b> },
    { id: 'low', title: 'Аптек ниже 3,5', label: 'Ниже 3,5', value: low, show: (g) => <span className={low(g) ? 'bad' : ''}>{low(g)} из {g.list.length}</span> },
    { id: 'month', title: 'Плохих за месяц', label: 'За месяц', value: (g) => add(g, (r) => r.negativeMonth), show: (g) => `${add(g, (r) => r.negativeMonth)} из ${add(g, (r) => r.reviewsMonth)}` },
    { id: 'year', title: 'Плохих за год', label: 'За год', value: (g) => share(add(g, (r) => r.negativeYear), add(g, (r) => r.reviewsYear)), show: (g) => percent(share(add(g, (r) => r.negativeYear), add(g, (r) => r.reviewsYear))) },
    { id: 'count', title: 'Оценок всего', label: 'Оценок', value: (g) => add(g, (r) => r.ratingsCount), show: (g) => count(add(g, (r) => r.ratingsCount)) },
  ]
  return <DataTable rows={rows} columns={columns} keyOf={(g) => g.id} to={to} sort={sort} setSort={setSort} name={{ title: 'Кто', value: (g) => g.title, show: (g) => <><b>{g.title}</b><small>{g.sub}, {g.list.length} {plural(g.list.length, 'аптека', 'аптеки', 'аптек')}</small></> }} />
}
