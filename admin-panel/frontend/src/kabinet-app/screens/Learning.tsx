import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useCourse, useCourses, type Learner, type View } from '../api'
import { day, percent, plural, share } from '../format'
import { placeOf } from '../groups'
import { Go, useGo } from '../nav'
import { Empty, Failed, Skeleton, Tabs, useTell } from '../ui'

export function Learning({ view }: { view: View }) {
  const { id } = useParams()
  const courses = useCourses(view)
  const go = useGo()
  const tell = useTell()
  const course = courses.data?.find((c) => c.id === id) ?? courses.data?.[0]
  const q = useCourse(view, course?.id)
  const [show, setShow] = useState<'left' | 'passed'>('left')
  const [need, setNeed] = useState('')
  const groups = useMemo(() => {
    const s = need.trim().toLowerCase()
    const by = new Map<string, Learner[]>()
    for (const p of q.data?.people ?? []) {
      if ((p.state === 'passed') !== (show === 'passed')) continue
      if (s && !`${p.name} № ${p.profileId} ${p.city} ${p.address} ${p.manager}`.toLowerCase().includes(s)) continue
      // A manager looks by pharmacy, everyone above by manager.
      const k = view.role === 'manager' || view.role === 'pharmacy' ? `№ ${p.profileId}, ${placeOf(p)}` : p.manager || 'МАС не указан'
      by.set(k, [...(by.get(k) ?? []), p])
    }
    return [...by].sort((a, b) => b[1].length - a[1].length)
  }, [q.data, show, need, view.role])

  if (courses.isPending) return <><h1>Обучение</h1><Skeleton /></>
  if (courses.isError) return <Failed error={courses.error} again={() => void courses.refetch()} />
  if (!course) return <><h1>Обучение</h1><Empty title="Курсов у этих аптек пока нет" /></>
  const left = course.people - course.passed
  const text = groups.map(([k, list]) => `${k}\n${list.map((p) => `- ${p.name}`).join('\n')}`).join('\n\n')
  const copy = () => navigator.clipboard.writeText(text).then(() => tell('Список скопирован'), () => tell('Браузер не дал скопировать'))
  return (
    <>
      <h1>Обучение</h1>
      {courses.data.length > 1 && (
        <label className="lab narrow">Курс
          <select className="field" value={course.id} onChange={(e) => go(`learning/${e.target.value}`, true)}>
            {courses.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <section className="week"><div className="big"><b className="num">{percent(share(course.passed, course.people))}</b><span>прошли «{course.name}»: {course.passed} из {course.people}{course.dueOn ? `, срок ${day(course.dueOn)}` : ''}</span></div></section>
      <div className="tools">
        <Tabs label="Кого показать" value={show} pick={setShow} options={[{ id: 'left', title: 'Не прошли', count: left }, { id: 'passed', title: 'Прошли', count: course.passed }]} />
        <input className="field" type="search" value={need} onChange={(e) => setNeed(e.target.value)} placeholder="Фамилия, город или аптека" aria-label="Найти человека" />
        {groups.length > 0 && <button className="btn" onClick={() => void copy()}>Скопировать список</button>}
      </div>
      {q.isPending ? <Skeleton /> : q.isError ? <Failed error={q.error} again={() => void q.refetch()} /> : groups.length === 0 ? <Empty title={need ? 'Никого не нашлось' : show === 'left' ? 'Прошли все' : 'Пока никто не прошёл'} /> : (
        <div className="folds">
          {groups.map(([k, list]) => (
            <details key={k} open={groups.length <= 6 || Boolean(need)}>
              <summary><b>{k}</b><span className="muted">{list.length} {plural(list.length, 'человек', 'человека', 'человек')}</span></summary>
              <ul className="list plain">{list.map((p) => (
                <li key={`${p.profileId}${p.name}`}><span><b>{p.name}</b><small><Go to={`pharmacy/${p.profileId}`}>№ {p.profileId}</Go> {placeOf(p)}</small></span><span className="muted">{p.state === 'passed' ? 'пройден' : p.state === 'started' ? `начат, ${p.progress}%` : 'не начат'}</span></li>
              ))}</ul>
            </details>
          ))}
        </div>
      )}
    </>
  )
}
