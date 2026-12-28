// Courses: all of them side by side, then the chosen one by division head, manager or pharmacy, by name and by day.

import { useMemo } from 'react'
import { CalendarDays, List, Users } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { useCourse, useCourses, usePeople, type Course, type Learner, type View } from '../api'
import { addDays, count, day, glue, percent, plural, share, today } from '../format'
import { placeOf } from '../groups'
import { groupBy, LEVEL_TITLE, levelsOf, type Group } from '../levels'
import { Go, useParam, useSort, useWord } from '../nav'
import { Columns, DataTable, Looks, Meter, Title, type Column } from '../parts'
import { Empty, Failed, Skeleton, Tabs, useTell } from '../ui'

const LOOKS = ['who', 'names', 'days'] as const
type Person = Learner & { division: number | null; director: string }

export function Learning({ view }: { view: View }) {
  const { id } = useParams()
  const courses = useCourses(view)
  const people = usePeople()
  const course = courses.data?.find((c) => c.id === id) ?? courses.data?.[0]
  const q = useCourse(view, course?.id)
  const [look, setLook] = useParam('look', LOOKS, 'who')
  const list = useMemo<Person[]>(() => {
    const place = new Map((people.data?.pharmacies ?? []).map((p) => [p.profileId, p]))
    return (q.data?.people ?? []).map((p) => ({ ...p, division: place.get(p.profileId)?.division ?? null, director: place.get(p.profileId)?.director ?? '' }))
  }, [q.data, people.data])
  if (courses.isError) return <Failed error={courses.error} again={() => void courses.refetch()} />
  const week = addDays(today(), -6)
  const lately = list.filter((p) => p.passedOn && p.passedOn >= week).length
  return (
    <>
      <Title help="learning">Обучение</Title>
      {courses.isPending ? <Skeleton /> : !course ? <Empty title="Курсов у этих аптек пока нет" /> : (
        <>
          <ul className="courses">{courses.data.map((c) => <CourseTab key={c.id} c={c} on={c.id === course.id} />)}</ul>
          <div className="tools">
            <h2>{course.name}</h2>
            <Looks value={look} pick={setLook} options={[{ id: 'who', title: 'Кто отстаёт', icon: Users }, { id: 'names', title: 'Фамилии', icon: List }, { id: 'days', title: 'По дням', icon: CalendarDays }]} />
          </div>
          <p className="muted">Прошли {count(course.passed)} из {count(course.people)}{course.started ? `, начали и не закончили ${count(course.started)}` : ''}{lately ? `. За последние 7 дней прошли ${lately}` : ''}{course.dueOn ? `. Срок ${day(course.dueOn)}` : ''}.</p>
          {q.isPending || people.isPending ? <Skeleton /> : q.isError ? <Failed error={q.error} again={() => void q.refetch()} />
            : look === 'who' ? <Who list={list} view={view} /> : look === 'names' ? <Names list={list} /> : <Days list={list} />}
        </>
      )}
    </>
  )
}

const CourseTab = ({ c, on }: { c: Course; on: boolean }) => (
  <li>
    <Go to={`learning/${c.id}`} className={on ? 'course on' : 'course'}>
      <span>{c.name}</span>
      <b>{percent(share(c.passed, c.people))}</b>
      <Meter part={c.passed} whole={c.people} />
      <small>{count(c.passed)} из {count(c.people)}</small>
    </Go>
  </li>
)

const passed = (l: Learner[]) => l.filter((p) => p.state === 'passed').length

function Who({ list, view }: { list: Person[]; view: View }) {
  const levels = levelsOf(view)
  const [by, setBy] = useParam('by', levels, levels[0])
  const [sort, setSort] = useSort()
  const rows = useMemo(() => groupBy(list, by).sort((a, b) => passed(a.list) / a.list.length - passed(b.list) / b.list.length || b.list.length - a.list.length), [list, by])
  type G = Group<Person>
  const columns: Column<G>[] = [
    { id: 'share', title: 'Прошли', first: 'asc', value: (g) => passed(g.list) / g.list.length, show: (g) => <span className="with-meter wide">{percent(share(passed(g.list), g.list.length))}<Meter part={passed(g.list)} whole={g.list.length} /></span> },
    { id: 'passed', title: 'Человек', value: (g) => passed(g.list), show: (g) => `${passed(g.list)} из ${g.list.length}` },
    { id: 'started', title: 'Начали', value: (g) => g.list.filter((p) => p.state === 'started').length, show: (g) => g.list.filter((p) => p.state === 'started').length },
    { id: 'left', title: 'Осталось', value: (g) => g.list.length - passed(g.list), show: (g) => g.list.length - passed(g.list) },
  ]
  return (
    <div className="panel">
      {levels.length > 1 && <Tabs label="По кому" value={by} pick={setBy} options={levels.map((l) => ({ id: l, title: LEVEL_TITLE[l] }))} />}
      <DataTable
        rows={rows} columns={columns} keyOf={(g) => g.id} to={(g) => (by === 'pharmacy' ? g.to : `learning${g.to}`)} sort={sort} setSort={setSort}
        name={{ title: 'Кто', value: (g) => g.title, show: (g) => <><b>{g.title}</b><small>{g.sub}</small></> }}
      />
    </div>
  )
}

const SHOW = ['left', 'passed'] as const
function Names({ list }: { list: Person[] }) {
  const tell = useTell()
  const [show, setShow] = useParam('show', SHOW, 'left')
  const [word, setWord] = useWord('q')
  const [sort, setSort] = useSort()
  const need = word.trim().toLowerCase()
  const rows = list.filter((p) => (p.state === 'passed') === (show === 'passed') && (!need || `${p.name} № ${p.profileId} ${placeOf(p)} ${p.manager}`.toLowerCase().includes(need)))
  const copy = () => {
    const text = groupBy(rows, 'manager').map((g) => `${g.title}\n${g.list.map((p) => `- ${p.name}, № ${p.profileId}`).join('\n')}`).join('\n\n')
    navigator.clipboard.writeText(text).then(() => tell('Список скопирован, по МАС'), () => tell('Браузер не дал скопировать'))
  }
  const columns: Column<Person>[] = [
    { id: 'manager', title: 'МАС', left: true, first: 'asc', value: (p) => p.manager || null, show: (p) => glue(p.manager) || '—' },
    { id: 'state', title: 'Курс', value: (p) => (p.passedOn ? p.passedOn : p.progress), show: (p) => (p.state === 'passed' ? (p.passedOn ? `прошёл ${day(p.passedOn)}` : 'прошёл') : p.state === 'started' ? `начат, ${p.progress}%` : 'не начат') },
  ]
  return (
    <>
      <div className="tools">
        <Tabs label="Кого показать" value={show} pick={setShow} options={[{ id: 'left', title: 'Не прошли', count: list.length - passed(list) }, { id: 'passed', title: 'Прошли', count: passed(list) }]} />
        <input className="field find" type="search" value={word} onChange={(e) => setWord(e.target.value)} placeholder="Фамилия, город или аптека" aria-label="Найти человека" />
        {rows.length > 0 && <button className="btn" onClick={copy}>Скопировать список</button>}
      </div>
      <div className="panel">
        <DataTable
          rows={rows} columns={columns} keyOf={(p) => `${p.profileId}${p.name}`} to={(p) => `pharmacy/${p.profileId}`} sort={sort} setSort={setSort} empty={need ? 'Никого не нашлось' : show === 'left' ? 'Прошли все' : 'Пока никто не прошёл'}
          name={{ title: 'Фармацевт', value: (p) => p.name, show: (p) => <><b>{p.name}</b><small>№ {p.profileId}, {placeOf(p)}</small></> }}
        />
      </div>
    </>
  )
}

const SPAN = 28
function Days({ list }: { list: Person[] }) {
  const by = new Map<string, number>()
  for (const p of list) if (p.passedOn) by.set(p.passedOn, (by.get(p.passedOn) ?? 0) + 1)
  const now = today()
  const cols = Array.from({ length: SPAN }, (_, i) => {
    const iso = addDays(now, i - SPAN + 1)
    const n = by.get(iso) ?? 0
    return { key: iso, label: String(Number(iso.slice(8))), value: n, tip: `${day(iso)}: ${n ? `прошли ${n} ${plural(n, 'человек', 'человека', 'человек')}` : 'никто'}` }
  })
  const recent = cols.reduce((a, c) => a + c.value, 0)
  return (
    <div className="panel">
      <p className="say">За четыре недели прошли {recent} {plural(recent, 'человек', 'человека', 'человек')}{list.length ? `, всего ${passed(list)} из ${list.length}` : ''}.</p>
      <Columns tall note="Сколько человек прошли курс в каждый день, наведите на столбик" cols={cols} />
    </div>
  )
}
