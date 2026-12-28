import { useSearchParams } from 'react-router-dom'
import { useTasks, type Task, type View } from '../api'
import { day, plural } from '../format'
import { Go } from '../nav'
import { Empty, Failed, Skeleton, Tabs } from '../ui'

const REPEAT = { none: '', weekly: 'каждую неделю', monthly: 'каждый месяц' } as const
const done = (t: Task) => t.accepted + t.waiting

export function Tasks({ view }: { view: View }) {
  const q = useTasks(view)
  const [sp, setSp] = useSearchParams()
  const tab = sp.get('show') ?? 'live'
  const create = <Go to="tasks/new" className="btn main">Новое задание</Go>
  if (q.isPending) return <><div className="head"><h1>Задания</h1>{create}</div><Skeleton /></>
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const over = (t: Task) => t.cancelled || t.accepted === t.total
  const groups = { live: q.data.filter((t) => !over(t)), check: q.data.filter((t) => !t.cancelled && t.waiting > 0), late: q.data.filter((t) => t.late), over: q.data.filter(over) }
  const list = groups[tab as keyof typeof groups] ?? groups.live
  return (
    <>
      <div className="head"><h1>Задания</h1>{create}</div>
      <Tabs label="Какие задания" value={tab} pick={(id) => setSp((p) => { p.set('show', id); return p }, { replace: true })} options={[
        { id: 'live', title: 'Идут', count: groups.live.length }, { id: 'check', title: 'Проверить', count: groups.check.length }, { id: 'late', title: 'Просрочены', count: groups.late.length }, { id: 'over', title: 'Закончены' },
      ]} />
      {list.length ? <ul className="list">{list.map((t) => <TaskLine key={t.id} t={t} />)}</ul> : (
        <Empty title={q.data.length ? 'Здесь пусто' : 'Заданий пока нет'}>
          {!q.data.length && <p>Например: сфотографировать витрину с сезонным товаром или дозаказать то, что закончилось.</p>}
        </Empty>
      )}
    </>
  )
}

export function TaskLine({ t }: { t: Task }) {
  const n = done(t)
  return (
    <li className={`task-line${t.late ? ' urgent' : ''}`}>
      <span className="grow">
        <b>{t.title}</b>
        <small>
          {t.cancelled ? 'Отменено' : t.late ? `Срок был ${day(t.dueOn)}` : `Срок ${day(t.dueOn)}`}{REPEAT[t.repeat] && `, ${REPEAT[t.repeat]}`}
          {t.waiting > 0 && `. ${t.waiting} ${plural(t.waiting, 'отчёт ждёт', 'отчёта ждут', 'отчётов ждут')} проверки`}
        </small>
        {!t.cancelled && <Progress t={t} />}
      </span>
      <span className="fact"><b className="num">{n} из {t.total}</b><small>сдали</small></span>
      <Go to={`tasks/${t.id}`} className="btn" label={`Открыть задание: ${t.title}`}>{t.waiting > 0 ? 'Проверить' : 'Открыть'}</Go>
    </li>
  )
}

export function Progress({ t }: { t: Task }) {
  const pct = (n: number) => `${(n / Math.max(1, t.total)) * 100}%`
  return (
    <span className="progress" role="img" aria-label={`Принято ${t.accepted}, на проверке ${t.waiting}, всего ${t.total}`}>
      <i style={{ width: pct(t.accepted) }} />
      <i className="half" style={{ width: pct(t.waiting) }} />
    </span>
  )
}
