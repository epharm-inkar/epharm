// «Прослушка»: what is said at the till. What customers asked for and did not get, where and how they are spoken to, the talks.

import { useEffect, useMemo, useState } from 'react'
import { Lightbulb, MessagesSquare, PackageX, Pause, Play, Users } from 'lucide-react'
import { usePeople, type View } from '../api'
import { heardIn, lostByDay, talksIn, wantedIn, type Heard, type Talk } from '../example/listen'
import { chance } from '../example/base'
import { findsIn } from '../example/finds'
import { count, money, percent, period, plural, share, weekday, when } from '../format'
import { inside } from '../groups'
import { groupBy, LEVEL_TITLE, levelsOf, type Group } from '../levels'
import { Go, useParam, useSort } from '../nav'
import { AllButton, Columns, DataTable, Looks, Meter, Title, useAll, type Column } from '../parts'
import { Failed, Sheet, Skeleton, Tabs } from '../ui'
import { Finds } from './Finds'
import { NoSource } from './NoSource'

const LOOKS = ['finds', 'goods', 'people', 'talks'] as const
const OUTCOME = { lost: 'Ушёл без покупки', saved: 'Заказали из соседней', sold: 'Купил' } as const
const OUTCOMES = ['all', 'lost', 'saved', 'sold'] as const
const add = (list: Heard[], pick: (h: Heard) => number) => list.reduce((a, h) => a + pick(h), 0)
const task = (title: string, body: string) => `tasks/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`

export function Listen({ view }: { view: View }) {
  const people = usePeople()
  const [look, setLook] = useParam('look', LOOKS, 'finds')
  const places = useMemo(() => (people.data?.pharmacies ?? []).filter(inside(view)), [people.data, view])
  const heard = useMemo(() => heardIn(places), [places])
  const finds = useMemo(() => findsIn(places), [places])
  const wanted = useMemo(() => wantedIn(heard), [heard])
  if (people.isError) return <Failed error={people.error} again={() => void people.refetch()} />
  const title = <Title help="listen" example>Прослушка</Title>
  if (people.isPending) return <>{title}<Skeleton rows={8} /></>
  if (!heard.length) return <>{title}<NoSource title="Здесь пока не слушаем" text="Микрофон ставят на кассу. Когда он появится в этих аптеках, разговоры будут здесь." /></>
  const days = lostByDay(heard)
  const talks = add(heard, (h) => h.talks)
  const lost = add(heard, (h) => h.lost)
  const more = lost - add(heard, (h) => h.lostBefore)
  const noChange = add(heard, (h) => h.noChange)
  const rude = add(heard, (h) => h.rude)
  const mean = (pick: (h: Heard) => number) => Math.round(add(heard, (h) => pick(h) * h.talks) / Math.max(1, talks))
  return (
    <>
      {title}
      <p className="muted lead">Микрофон на кассе слышит то, чего нет в отчётах. Слушаем {heard.length} {plural(heard.length, 'аптеку', 'аптеки', 'аптек')}, {period(days[0].day, days[6].day)}</p>
      <section className="panel week" aria-label="Неделя в цифрах">
        <div className="big">
          <span className="muted">Покупатели ушли с деньгами</span>
          <b className="num bad">{money(lost)}</b>
          <span>за неделю, на {money(Math.abs(more))} {more >= 0 ? 'больше' : 'меньше'} прошлой</span>
        </div>
        <Columns tall note="Потери по дням, наведите на столбик" cols={days.map((d) => ({ key: d.day, label: weekday(d.day), value: d.lost, tip: `${money(d.lost)}, без покупки ушли ${count(d.refused)}` }))} />
        <ul className="facts">
          <li><span><span>Разговоров</span><b>{count(talks)}</b><small>без покупки ушли {count(add(heard, (h) => h.refused))}</small></span></li>
          <li><span><span>Находок</span><b>{count(finds.length)}</b><small>о чём без записи не узнать</small></span></li>
          <li><span><span>Предложили ещё</span><b>{percent(mean((h) => h.offered))}</b><small>совет или товар к покупке</small></span></li>
          <li><span><span>Нет сдачи</span><b className={noChange ? 'bad' : ''}>{count(noChange)}</b><small>{rude ? `и ${count(rude)} ${plural(rude, 'грубый ответ', 'грубых ответа', 'грубых ответов')}` : 'грубых ответов нет'}</small></span></li>
        </ul>
      </section>
      <div className="tools">
        <Looks value={look} pick={setLook} options={[{ id: 'finds', title: 'Находки', icon: Lightbulb }, { id: 'goods', title: 'Чего нет', icon: PackageX }, { id: 'people', title: 'Люди', icon: Users }, { id: 'talks', title: 'Разговоры', icon: MessagesSquare }]} />
      </div>
      {look === 'finds' ? <Finds list={finds} /> : look === 'goods' ? <Goods wanted={wanted} of={heard.length} /> : look === 'people' ? <People heard={heard} view={view} /> : <Talks list={talksIn(places)} />}
    </>
  )
}

function Goods({ wanted, of }: { wanted: ReturnType<typeof wantedIn>; of: number }) {
  const [sort, setSort] = useSort()
  const columns: Column<(typeof wanted)[number]>[] = [
    { id: 'lost', title: 'Не продали', value: (g) => g.lost, show: (g) => <b className="bad">{money(g.lost)}</b> },
    { id: 'asked', title: 'Спросили', value: (g) => g.asked, show: (g) => `${count(g.asked)} ${plural(g.asked, 'раз', 'раза', 'раз')}` },
    { id: 'pharmacies', title: 'В скольких аптеках', label: 'Аптек', value: (g) => g.pharmacies, show: (g) => `${g.pharmacies} из ${of}` },
    { id: 'nearby', title: 'Лежит в сети', label: 'Есть в сети', value: (g) => g.nearby, show: (g) => `${g.nearby} апт.` },
    { id: 'do', title: '', label: 'Что сделать', left: true, value: () => null, show: (g) => <Go to={task(`Заказать: ${g.name}`, `Покупатели спросили ${g.asked} раз за неделю и ушли без покупки: ${g.why}. Товар есть в ${g.nearby} аптеках сети.`)} className="link">Дать задание</Go> },
  ]
  return (
    <div className="panel"><DataTable rows={wanted} columns={columns} keyOf={(g) => g.id} sort={sort} setSort={setSort} name={{ title: 'Что спрашивали', value: (g) => g.name, show: (g) => <><b>{g.name}</b><small>{g.why}</small></> }} /></div>
  )
}

function People({ heard, view }: { heard: Heard[]; view: View }) {
  const levels = levelsOf(view)
  const [by, setBy] = useParam('by', levels, levels[0])
  const [sort, setSort] = useSort()
  const rows = groupBy(heard, by).sort((a, b) => add(b.list, (h) => h.lost) - add(a.list, (h) => h.lost))
  const mean = (g: Group<Heard>, pick: (h: Heard) => number) => Math.round(add(g.list, (h) => pick(h) * h.talks) / Math.max(1, add(g.list, (h) => h.talks)))
  const meter = (v: number) => <span className="with-meter">{v}%<Meter part={v} whole={100} /></span>
  const columns: Column<Group<Heard>>[] = [
    { id: 'lost', title: 'Ушло без покупки', label: 'Ушло', value: (g) => add(g.list, (h) => h.lost), show: (g) => <b className="bad">{money(add(g.list, (h) => h.lost))}</b> },
    { id: 'refused', title: 'Из разговоров', label: 'Без покупки', value: (g) => share(add(g.list, (h) => h.refused), add(g.list, (h) => h.talks)), show: (g) => `${percent(share(add(g.list, (h) => h.refused), add(g.list, (h) => h.talks)))} из ${count(add(g.list, (h) => h.talks))}` },
    { id: 'greeted', title: 'Поздоро\u00adвались', label: 'Здороваются', first: 'asc', value: (g) => mean(g, (h) => h.greeted), show: (g) => meter(mean(g, (h) => h.greeted)) },
    { id: 'offered', title: 'Предложили ещё', label: 'Предлагают', first: 'asc', value: (g) => mean(g, (h) => h.offered), show: (g) => meter(mean(g, (h) => h.offered)) },
    { id: 'change', title: 'Нет сдачи', value: (g) => add(g.list, (h) => h.noChange), show: (g) => count(add(g.list, (h) => h.noChange)), none: (g) => !add(g.list, (h) => h.noChange) },
    { id: 'rude', title: 'Грубость', value: (g) => add(g.list, (h) => h.rude), show: (g) => { const n = add(g.list, (h) => h.rude); return <span className={n ? 'bad' : ''}>{n}</span> }, none: (g) => !add(g.list, (h) => h.rude) },
  ]
  return (
    <>
      {levels.length > 1 && <div className="tools"><Tabs label="По кому" value={by} pick={setBy} options={levels.map((l) => ({ id: l, title: LEVEL_TITLE[l] }))} /></div>}
      <div className="panel"><DataTable
        rows={rows} columns={columns} keyOf={(g) => g.id} to={(g) => (by === 'pharmacy' ? g.to : `listen?look=people${g.to.replace('?', '&')}`)} sort={sort} setSort={setSort}
        name={{ title: by === 'pharmacy' ? 'Аптека' : 'Кто', value: (g) => g.title, show: (g) => <><b>{g.title}</b><small>{by === 'pharmacy' ? g.sub : `${g.sub}, ${g.list.length} апт.`}</small></> }}
      /></div>
    </>
  )
}

function Talks({ list }: { list: Talk[] }) {
  const [outcome, setOutcome] = useParam('outcome', OUTCOMES, 'all')
  const [open, setOpen] = useState<Talk | null>(null)
  const shown = list.filter((t) => outcome === 'all' || t.outcome === outcome)
  const all = useAll(shown.length)
  return (
    <>
      <div className="tools"><Tabs label="Чем закончилось" value={outcome} pick={setOutcome} options={[{ id: 'all', title: 'Все' }, ...(['lost', 'saved', 'sold'] as const).map((o) => ({ id: o, title: OUTCOME[o], count: list.filter((t) => t.outcome === o).length }))]} /></div>
      <ul className="panel list talks">
        {shown.slice(0, all.n).map((t) => (
          <li key={t.id}>
            <button className="play" onClick={() => setOpen(t)} aria-label={`Открыть разговор: ${t.topic}, № ${t.profileId}`}><Play size={18} aria-hidden="true" /></button>
            <span className="grow">
              <b>{t.topic}</b>
              <small>№ {t.profileId}, {t.city}. {t.staff}, {when(t.at)}</small>
              <span className="clip">«{t.lines[0].text}»</span>
            </span>
            <span className="fact"><b className={`num ${t.outcome === 'lost' ? 'bad' : 'good'}`}>{t.outcome === 'lost' ? '−' : '+'}{money(t.amount)}</b><small>{OUTCOME[t.outcome].toLowerCase()}</small></span>
          </li>
        ))}
      </ul>
      <AllButton all={all} total={shown.length} />
      {open && <TalkSheet t={open} close={() => setOpen(null)} />}
    </>
  )
}

/** The words light up as the talk goes on; an example has no sound. */
function TalkSheet({ t, close }: { t: Talk; close: () => void }) {
  const [at, setAt] = useState(0)
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!on) return
    const timer = window.setInterval(() => setAt((x) => Math.min(t.seconds, x + 0.25)), 125)
    return () => window.clearInterval(timer)
  }, [on, t.seconds])
  const over = at >= t.seconds
  const playing = on && !over
  const words = t.lines.reduce((a, l) => a + l.text.length, 0)
  const starts = t.lines.map((_, i) => (t.lines.slice(0, i).reduce((a, l) => a + l.text.length, 0) / words) * t.seconds)
  const now = at > 0 ? starts.filter((s) => s <= at).length - 1 : -1
  const clock = (s: number) => `0:${String(Math.floor(s)).padStart(2, '0')}`
  return (
    <Sheet title={t.topic} close={close}>
      <p className="muted">Аптека № {t.profileId}, {t.city}. {t.staff}, {when(t.at)}. МАС {t.manager}</p>
      <div className="player">
        <button className="play" onClick={() => { if (over) setAt(0); setOn(!playing) }} aria-label={playing ? 'Остановить' : 'Проиграть'}>{playing ? <Pause size={20} aria-hidden="true" /> : <Play size={20} aria-hidden="true" />}</button>
        <span className="wave" aria-hidden="true">{Array.from({ length: 48 }, (_, i) => <i key={i} className={(i / 48) * t.seconds < at ? 'on' : ''} style={{ height: `${22 + chance(i + t.profileId) * 78}%` }} />)}</span>
        <span className="num muted">{clock(at)} / {clock(t.seconds)}</span>
      </div>
      <ul className="lines">{t.lines.map((l, i) => <li key={i} className={`${l.who}${i === now ? ' now' : ''}`}><small>{l.who === 'buyer' ? 'Покупатель' : 'Фармацевт'}</small>{l.text}</li>)}</ul>
      <p className={t.outcome === 'lost' ? 'verdict-line bad-line' : 'verdict-line'}><b>{OUTCOME[t.outcome]}, {money(t.amount)}.</b> {t.tip}</p>
      <p className="muted">Это пример: разговор придуман, звука в нём нет.</p>
      <div className="actions">
        <Go to={`tasks/new?pharmacy=${t.profileId}&title=${encodeURIComponent(`Разобрать разговор: ${t.topic.toLowerCase()}`)}&body=${encodeURIComponent(t.tip)}`} className="btn main">Дать задание</Go>
        <Go to={`pharmacy/${t.profileId}`} className="btn">Страница аптеки</Go>
      </div>
    </Sheet>
  )
}
