// «Камеры»: what the cameras noticed by themselves, who deals with it, and every camera at a glance. Demonstration only.

import { useMemo, useState } from 'react'
import { Bell, LayoutGrid, Users } from 'lucide-react'
import { usePeople, type View } from '../api'
import { alertsIn, camerasIn, setAlert, SPOTS, type Alert, type Camera, type Spot } from '../example/cameras'
import { count, percent, plural, share, when } from '../format'
import { inside } from '../groups'
import { groupBy, LEVEL_TITLE, levelsOf, type Group } from '../levels'
import { Go, useParam, useSort } from '../nav'
import { AllButton, DataTable, Looks, Meter, Title, useAll, type Column } from '../parts'
import { touch, useShowState } from '../show'
import { Empty, Failed, Sheet, Skeleton, Tabs, useTell } from '../ui'
import { CameraScene } from './CameraScene'

const LOOKS = ['alerts', 'cameras', 'people'] as const
const STATES = ['open', 'new', 'in_work', 'done'] as const
const STATE_TITLE = { new: 'никто не взял', in_work: 'разбирают', done: 'разобрались' } as const
const is = (state: (typeof STATES)[number]) => (a: Alert) => (state === 'open' ? a.state !== 'done' : a.state === state)
const mean = (list: Alert[]) => { const took = list.filter((a) => a.state !== 'new'); return took.length ? Math.round(took.reduce((a, x) => a + x.reaction, 0) / took.length) : null }

export function Cameras({ view }: { view: View }) {
  const people = usePeople()
  const { version } = useShowState()
  const [look, setLook] = useParam('look', LOOKS, 'alerts')
  const [open, setOpen] = useState<Alert | Camera | null>(null)
  const places = useMemo(() => (people.data?.pharmacies ?? []).filter(inside(view)), [people.data, view])
  // An alert taken in the window is counted again: that is what `version` is for.
  const { alerts, cameras } = useMemo(() => { void version; const found = alertsIn(places); return { alerts: found, cameras: camerasIn(places, found) } }, [places, version])
  const title = <Title help="cameras">Камеры</Title>
  if (people.isPending) return <>{title}<Skeleton rows={8} /></>
  if (people.isError) return <Failed error={people.error} again={() => void people.refetch()} />
  const off = cameras.filter((c) => !c.online).length
  const live = alerts.filter(is('open'))
  const urgent = live.filter((a) => a.kind.urgent).length
  const speed = mean(alerts)
  const now = open && 'kind' in open ? (alerts.find((a) => a.id === open.id) ?? open) : open
  return (
    <>
      {title}
      <p className="muted lead">Камера сама замечает, что не так, и пишет тому, кто может исправить</p>
      <section className="panel facts-only" aria-label="Сутки в цифрах">
        <ul className="facts">
          <li><span><span>Открытых алертов</span><b className={live.length ? 'bad' : ''}>{live.length}</b><small>{urgent ? `срочных ${urgent}` : 'срочных нет'}</small></span></li>
          <li><span><span>За сутки</span><b>{alerts.length}</b><small>разобрались с {alerts.length - live.length}</small></span></li>
          <li><span><span>Отвечают за</span><b>{speed === null ? '—' : `${speed} ${plural(speed, 'минуту', 'минуты', 'минут')}`}</b><small>в среднем</small></span></li>
          <li><span><span>Камер на связи</span><b>{count(cameras.length - off)}</b><small>{off ? `не отвечают ${off}` : 'все работают'}</small></span></li>
        </ul>
      </section>
      <div className="tools"><Looks value={look} pick={setLook} options={[{ id: 'alerts', title: 'Алерты', icon: Bell }, { id: 'cameras', title: 'Камеры', icon: LayoutGrid }, { id: 'people', title: 'По людям', icon: Users }]} /></div>
      {look === 'alerts' ? <Alerts list={alerts} show={setOpen} /> : look === 'cameras' ? <Wall list={cameras} show={setOpen} /> : <ByPeople list={alerts} view={view} />}
      {now && ('kind' in now ? <AlertSheet a={now} close={() => setOpen(null)} /> : <CameraSheet c={now} close={() => setOpen(null)} />)}
    </>
  )
}

function Alerts({ list, show }: { list: Alert[]; show: (a: Alert) => void }) {
  const [state, setState] = useParam('state', STATES, 'open')
  const shown = list.filter(is(state)).sort((a, b) => (state === 'done' ? 0 : Number(b.kind.urgent) - Number(a.kind.urgent)) || a.minutes - b.minutes)
  const all = useAll(shown.length, 12)
  const n = (s: (typeof STATES)[number]) => list.filter(is(s)).length
  return (
    <>
      <Tabs label="Состояние" value={state} pick={setState} options={[{ id: 'open', title: 'Открытые', count: n('open') }, { id: 'new', title: 'Никто не взял', count: n('new') }, { id: 'in_work', title: 'Разбирают', count: n('in_work') }, { id: 'done', title: 'Разобрались', count: n('done') }]} />
      {shown.length ? <ul className="cams">{shown.slice(0, all.n).map((a) => (
        <li key={a.id}>
          <button onClick={() => show(a)}>
            <CameraScene spot={a.kind.spot} of={a} alert={a} at={a.at} />
            <span>
              <b className={a.kind.urgent && a.state !== 'done' ? 'bad' : ''}>{a.kind.title}</b>
              <small>№ {a.profileId}, {a.city}. МАС {a.manager}</small>
              <small>{when(a.at)}, <span className={a.state === 'new' ? 'bad' : ''}>{STATE_TITLE[a.state]}</span></small>
            </span>
          </button>
        </li>
      ))}</ul> : <div className="panel"><Empty title="Здесь пусто" /></div>}
      <AllButton all={all} total={shown.length} />
    </>
  )
}

function Wall({ list, show }: { list: Camera[]; show: (c: Camera | Alert) => void }) {
  const options = ['all', ...(Object.keys(SPOTS) as Spot[])] as const
  const [spot, setSpot] = useParam('spot', options, 'all')
  const [at] = useState(() => new Date().toISOString())
  const shown = list.filter((c) => spot === 'all' || c.spot === spot).sort((a, b) => Number(!a.online) - Number(!b.online) || Number(Boolean(b.alert)) - Number(Boolean(a.alert)))
  const all = useAll(shown.length, 16)
  return (
    <>
      <Tabs label="Где стоит" value={spot} pick={setSpot} options={options.map((s) => ({ id: s, title: s === 'all' ? 'Все' : SPOTS[s] }))} />
      <ul className="cams small">{shown.slice(0, all.n).map((c) => (
        <li key={c.id}>
          <button onClick={() => show(c.alert ?? c)} disabled={!c.online}>
            {c.online ? <CameraScene spot={c.spot} of={c} alert={c.alert} at={at} /> : <span className="no-photo">Нет связи</span>}
            <span><b>№ {c.profileId}, {SPOTS[c.spot].toLowerCase()}</b><small className={c.alert ? 'bad' : ''}>{!c.online ? 'не отвечает, заявка отправлена' : (c.alert?.kind.title ?? 'всё спокойно')}</small></span>
          </button>
        </li>
      ))}</ul>
      <AllButton all={all} total={shown.length} />
    </>
  )
}

function ByPeople({ list, view }: { list: Alert[]; view: View }) {
  const levels = levelsOf(view)
  const [by, setBy] = useParam('by', levels, levels[0])
  const [sort, setSort] = useSort()
  const n = (g: Group<Alert>, test: (a: Alert) => boolean) => g.list.filter(test).length
  const rows = groupBy(list, by).sort((a, b) => n(b, is('open')) - n(a, is('open')) || b.list.length - a.list.length)
  const figure = (id: string, title: string, test: (a: Alert) => boolean, bad?: boolean): Column<Group<Alert>> => ({ id, title, value: (g) => n(g, test), show: (g) => <span className={bad && n(g, test) ? 'bad' : ''}>{n(g, test)}</span>, none: (g) => !n(g, test) })
  return (
    <>
      {levels.length > 1 && <Tabs label="По кому" value={by} pick={setBy} options={levels.map((l) => ({ id: l, title: LEVEL_TITLE[l] }))} />}
      <div className="panel"><DataTable
        rows={rows} keyOf={(g) => g.id} to={(g) => (by === 'pharmacy' ? g.to : `cameras${g.to}`)} sort={sort} setSort={setSort} empty="Алертов нет"
        columns={[
          figure('open', 'Открытые', is('open')), figure('urgent', 'Срочные', (a) => a.kind.urgent && a.state !== 'done', true), figure('day', 'За сутки', () => true),
          { id: 'speed', title: 'Отвечают за', first: 'asc', value: (g) => mean(g.list), show: (g) => { const m = mean(g.list); return m === null ? '—' : `${m} мин` } },
          { id: 'done', title: 'Разобрались', value: (g) => share(n(g, is('done')), g.list.length), show: (g) => { const v = share(n(g, is('done')), g.list.length); return <span className="with-meter">{percent(v)}<Meter part={v ?? 0} whole={100} /></span> } },
        ]}
        name={{ title: by === 'pharmacy' ? 'Аптека' : 'Кто', value: (g) => g.title, show: (g) => <><b>{g.title}</b><small>{g.sub}</small></> }}
      /></div>
    </>
  )
}

function AlertSheet({ a, close }: { a: Alert; close: () => void }) {
  const tell = useTell()
  const change = (state: 'in_work' | 'done', said: string) => { setAlert(a.id, state); touch(); tell(said) }
  return (
    <Sheet title={a.kind.title} close={close}>
      <div className="cam-big"><CameraScene spot={a.kind.spot} of={a} alert={a} at={a.at} /></div>
      <p>{a.kind.text}</p>
      <p className="muted"><b>Что сделать:</b> {a.kind.todo.charAt(0).toLowerCase() + a.kind.todo.slice(1)}</p>
      <p className="muted">Аптека № {a.profileId}, {a.city}, {a.address}. На смене {a.staff}, {when(a.at)}. {a.state === 'new' ? `Сообщение ушло МАС ${a.manager}${a.kind.urgent ? ` и дивизионеру ${a.director}` : ''}.` : `Взял МАС ${a.manager}, ${STATE_TITLE[a.state]}.`}</p>
      <div className="actions">
        {a.state === 'new' && <button className="btn main" onClick={() => change('in_work', 'Взяли в работу')}>Взять в работу</button>}
        {a.state === 'in_work' && <button className="btn main" onClick={() => { change('done', 'Алерт закрыт'); close() }}>Разобрались</button>}
        <Go to={`tasks/new?pharmacy=${a.profileId}&title=${encodeURIComponent(a.kind.todo)}&body=${encodeURIComponent(a.kind.text)}`} className="btn">Дать задание</Go>
        <Go to={`pharmacy/${a.profileId}`} className="btn">Страница аптеки</Go>
      </div>
    </Sheet>
  )
}

function CameraSheet({ c, close }: { c: Camera; close: () => void }) {
  const [at] = useState(() => new Date().toISOString())
  return (
    <Sheet title={`№ ${c.profileId}, ${SPOTS[c.spot].toLowerCase()}`} close={close}>
      <div className="cam-big"><CameraScene spot={c.spot} of={c} at={at} /></div>
      <p>Всё спокойно.</p><p className="muted">{c.city}, {c.address}. МАС {c.manager}</p>
      <div className="actions"><Go to={`pharmacy/${c.profileId}`} className="btn">Страница аптеки</Go></div>
    </Sheet>
  )
}
