// «Мерч»: photos of the shelves against what should stand there.

import { useMemo } from 'react'
import { Images, Table2 } from 'lucide-react'
import { usePeople, type View } from '../api'
import { shelfPicture, shelvesIn, type Shelf } from '../example/merch'
import { inWords, percent, plural, share, when } from '../format'
import { inside } from '../groups'
import { groupBy, LEVEL_TITLE, levelsOf, type Group } from '../levels'
import { Go, useParam, useSort } from '../nav'
import { AllButton, DataTable, Looks, Meter, Title, useAll, type Column } from '../parts'
import { Empty, Failed, Skeleton, Tabs } from '../ui'

const LOOKS = ['photos', 'table'] as const
const STATES = ['fix', 'wait', 'ok'] as const
const STATE = { fix: 'Поправить', wait: 'Ждём фото', ok: 'В порядке' } as const
const is = (state: Shelf['state']) => (s: Shelf) => s.state === state

export function Merch({ view }: { view: View }) {
  const people = usePeople()
  const [look, setLook] = useParam('look', LOOKS, 'photos')
  const list = useMemo(() => shelvesIn((people.data?.pharmacies ?? []).filter(inside(view))), [people.data, view])
  const title = <Title help="merch" example>Мерч</Title>
  if (people.isPending) return <>{title}<Skeleton rows={8} /></>
  if (people.isError) return <Failed error={people.error} again={() => void people.refetch()} />
  if (!list.length) return <>{title}<div className="panel"><Empty title="Полок пока нет" /></div></>
  const seen = list.filter((s) => s.state !== 'wait')
  const fix = list.filter(is('fix'))
  const score = Math.round(seen.reduce((a, s) => a + s.score, 0) / Math.max(1, seen.length))
  const missing = new Map<string, number>()
  for (const s of fix) for (const m of s.missing) missing.set(m, (missing.get(m) ?? 0) + 1)
  const [worst] = [...missing].sort((a, b) => b[1] - a[1])
  return (
    <>
      {title}
      <p className="muted lead">Фармацевт присылает фото полки, кабинет сверяет его с планом выкладки и отмечает, чего не хватает</p>
      <section className="panel facts-only" aria-label="Неделя в цифрах">
        <ul className="facts">
          <li><span><span>План выкладки</span><b>{percent(score)}</b><small>выполнен в среднем</small></span></li>
          <li><span><span>Поправить</span><b className={fix.length ? 'bad' : ''}>{fix.length}</b><small>{plural(fix.length, 'аптека', 'аптеки', 'аптек')} из {list.length}</small></span></li>
          <li><span><span>Ждём фото</span><b>{list.filter(is('wait')).length}</b><small>срок до конца недели</small></span></li>
          <li><span><span>Чаще всего нет</span><b className="word">{worst?.[0] ?? '—'}</b><small>{worst ? `на ${worst[1]} ${plural(worst[1], 'полке', 'полках', 'полках')}` : 'всё на месте'}</small></span></li>
        </ul>
      </section>
      <div className="tools">
        <Looks value={look} pick={setLook} options={[{ id: 'photos', title: 'Полки', icon: Images }, { id: 'table', title: 'По людям', icon: Table2 }]} />
      </div>
      {look === 'photos' ? <Photos list={list} /> : <Table list={list} view={view} />}
    </>
  )
}

function Photos({ list }: { list: Shelf[] }) {
  const [state, setState] = useParam('state', STATES, 'fix')
  const shown = list.filter(is(state)).sort((a, b) => a.score - b.score || b.at.localeCompare(a.at))
  const all = useAll(shown.length, 12)
  return (
    <>
      <Tabs label="Состояние" value={state} pick={setState} options={STATES.map((s) => ({ id: s, title: STATE[s], count: list.filter(is(s)).length }))} />
      {shown.length ? (
        <ul className="shelves">
          {shown.slice(0, all.n).map((s) => (
            <li key={s.id}>
              {s.state === 'wait' ? <span className="no-photo">Фото ещё не прислали</span> : <img src={shelfPicture(s.shelf, s.missing)} alt={s.missing.length ? `Полка «${s.shelf}», не хватает: ${s.missing.join(', ')}` : `Полка «${s.shelf}», всё на месте`} loading="lazy" />}
              <div>
                <b>{s.shelf}</b>
                <small><Go to={`pharmacy/${s.profileId}`}>№ {s.profileId}</Go>, {s.city}. МАС {s.manager}</small>
                <p className={s.missing.length ? 'bad' : 'muted'}>{s.state === 'wait' ? 'Попросили сегодня утром' : s.missing.length ? `Нет: ${inWords(s.missing)}` : 'Всё на месте'}</p>
                {s.state !== 'wait' && <small>{s.by}, {when(s.at)}</small>}
              </div>
              {s.state !== 'ok' && <Go to={`tasks/new?pharmacy=${s.profileId}&title=${encodeURIComponent(s.state === 'wait' ? `Прислать фото полки «${s.shelf}»` : `Поправить полку «${s.shelf}»`)}&body=${encodeURIComponent(s.missing.length ? `Не хватает: ${inWords(s.missing)}. Поставьте товар и пришлите новое фото.` : 'Нужно одно фото полки целиком.')}`} className="btn">Дать задание</Go>}
            </li>
          ))}
        </ul>
      ) : <div className="panel"><Empty title={state === 'fix' ? 'Поправлять нечего' : 'Здесь пусто'} /></div>}
      <AllButton all={all} total={shown.length} />
    </>
  )
}

function Table({ list, view }: { list: Shelf[]; view: View }) {
  const levels = levelsOf(view)
  const [by, setBy] = useParam('by', levels, levels[0])
  const [sort, setSort] = useSort()
  const n = (g: Group<Shelf>, state: Shelf['state']) => g.list.filter(is(state)).length
  const score = (g: Group<Shelf>) => { const seen = g.list.filter((s) => s.state !== 'wait'); return seen.length ? Math.round(seen.reduce((a, s) => a + s.score, 0) / seen.length) : null }
  const rows = groupBy(list, by).sort((a, b) => (score(a) ?? 101) - (score(b) ?? 101))
  const columns: Column<Group<Shelf>>[] = [
    { id: 'score', title: 'План выкладки', label: 'План', first: 'asc', value: score, show: (g) => { const v = score(g); return v === null ? 'нет фото' : <span className="with-meter">{v}%<Meter part={v} whole={100} /></span> } },
    { id: 'fix', title: 'Поправить', value: (g) => n(g, 'fix'), show: (g) => <span className={n(g, 'fix') ? 'bad' : ''}>{n(g, 'fix')}</span> },
    { id: 'wait', title: 'Ждём фото', value: (g) => n(g, 'wait'), show: (g) => n(g, 'wait') },
    { id: 'ok', title: 'В порядке', value: (g) => share(n(g, 'ok'), g.list.length), show: (g) => `${n(g, 'ok')} из ${g.list.length}` },
  ]
  return (
    <>
      {levels.length > 1 && <Tabs label="По кому" value={by} pick={setBy} options={levels.map((l) => ({ id: l, title: LEVEL_TITLE[l] }))} />}
      <div className="panel"><DataTable rows={rows} columns={columns} keyOf={(g) => g.id} to={(g) => (by === 'pharmacy' ? g.to : `merch?look=table${g.to.replace('?', '&')}`)} sort={sort} setSort={setSort}
        name={{ title: by === 'pharmacy' ? 'Аптека' : 'Кто', value: (g) => g.title, show: (g) => <><b>{g.title}</b><small>{g.sub}</small></> }} /></div>
    </>
  )
}
