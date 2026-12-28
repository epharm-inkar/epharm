import { Columns3, List } from 'lucide-react'
import { useShow, useTasks, type Task, type View } from '../api'
import { addDays, day, plural, today } from '../format'
import { Go, useParam } from '../nav'
import { Board, Looks, Title } from '../parts'
import { Empty, Failed, Skeleton, Tabs } from '../ui'

const REPEAT = { none: '', weekly: 'каждую неделю', monthly: 'каждый месяц' } as const
const done = (t: Task) => t.accepted + t.waiting

export const WHO = { pharmacy: 'аптекам', pharmacist: 'фармацевтам лично', manager: 'МАС', division: 'дивизионерам' } as const
const SHOW = ['live', 'check', 'late', 'over'] as const
const WHOSE = ['all', 'mine', 'given'] as const
const LOOKS = ['list', 'terms'] as const

export function Tasks({ view }: { view: View }) {
  const q = useTasks(view)
  const show = useShow()
  const [tab, setTab] = useParam('show', SHOW, 'live')
  const [whose, setWhose] = useParam('whose', WHOSE, 'all')
  const [look, setLook] = useParam('look', LOOKS, 'list')
  // A division head and a manager stand in the middle: some tasks are for them, others they give.
  const middle = view.role === 'division' || view.role === 'manager'
  const title = <Title help="tasks" example={show.on} action={<Go to="tasks/new" className="btn main">Новое задание</Go>}>Задания</Title>
  if (q.isPending) return <>{title}<Skeleton /></>
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const own = q.data.filter((t) => !middle || whose === 'all' || (t.executor === view.role) === (whose === 'mine'))
  const over = (t: Task) => t.cancelled || t.accepted === t.total
  const live = own.filter((t) => !over(t))
  const groups = { live, check: live.filter((t) => t.waiting > 0), late: live.filter((t) => t.late), over: own.filter(over) }
  const list = groups[tab]
  const soon = addDays(today(), 1)
  const looks = q.data.length > 0 && <Looks value={look} pick={setLook} options={[{ id: 'list', title: 'Список', icon: List }, { id: 'terms', title: 'По срокам', icon: Columns3 }]} />
  const card = (t: Task) => ({ id: t.id, to: `tasks/${t.id}`, title: t.title, text: `${WHO[t.executor]}, срок ${day(t.dueOn)}`, urgent: t.late, note: <Progress t={t} /> })
  return (
    <>
      {title}
      {middle && <div className="tools"><Tabs label="Чьи задания" value={whose} pick={setWhose} options={[{ id: 'all', title: 'Все' }, { id: 'mine', title: 'Поручили мне' }, { id: 'given', title: 'Поручены моим людям' }]} />{looks}</div>}
      {(look === 'list' || !middle) && <div className="tools">
        {look === 'list' && <Tabs label="Какие задания" value={tab} pick={setTab} options={[
          { id: 'live', title: 'Идут', count: groups.live.length }, { id: 'check', title: 'Проверить', count: groups.check.length }, { id: 'late', title: 'Просрочены', count: groups.late.length }, { id: 'over', title: 'Закончены' },
        ]} />}
        {!middle && looks}
      </div>}
      {!own.length ? (
        <div className="panel"><Empty title="Заданий пока нет">
          <p>Например: сфотографировать витрину с сезонным товаром, пройти курс, проверить сроки годности.</p>
          <Go to="tasks/new" className="btn main">Дать первое задание</Go>
        </Empty></div>
      ) : look === 'terms' ? <Board columns={[
        { id: 'late', title: 'Просрочены', bad: true, none: 'Просроченных нет', cards: groups.late.map(card) },
        { id: 'soon', title: 'Сегодня и завтра', none: 'Ничего срочного', cards: live.filter((t) => !t.late && t.dueOn <= soon).map(card) },
        { id: 'later', title: 'Позже', none: 'Пусто', cards: live.filter((t) => t.dueOn > soon).map(card) },
      ]} /> : list.length ? <ul className="panel list">{list.map((t) => <TaskLine key={t.id} t={t} />)}</ul> : <div className="panel"><Empty title="Здесь пусто" /></div>}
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
          {t.cancelled ? 'Отменено' : t.late ? `Срок был ${day(t.dueOn)}` : `Срок ${day(t.dueOn)}`}{REPEAT[t.repeat] && `, ${REPEAT[t.repeat]}`}. Кому: {WHO[t.executor]}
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
