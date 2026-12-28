import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useCancelTask, useCheckTarget, useTask, type Target, type Task, type View } from '../api'
import { day, when } from '../format'
import { Go } from '../nav'
import { problem } from '../session'
import { Failed, Sheet, Skeleton, Tabs, useTell } from '../ui'
import { Progress } from './Tasks'

const STATE = { new: 'не сдали', sent: 'на проверке', returned: 'вернули', accepted: 'принято' } as const
const EXECUTOR = { pharmacy: 'аптекам', manager: 'МАС', division: 'дивизионерам' } as const
const REPEAT = { none: '', weekly: ', повторяется каждую неделю', monthly: ', повторяется каждый месяц' } as const
type Show = 'sent' | 'open' | 'accepted'

export function TaskPage({ view }: { view: View }) {
  const { id = '' } = useParams()
  const q = useTask(view, id)
  const cancel = useCancelTask(view)
  const tell = useTell()
  const [picked, setPicked] = useState<Show | null>(null)
  const [sure, setSure] = useState(false)
  const [error, setError] = useState('')
  if (q.isPending) return <Skeleton rows={8} />
  if (q.isError) return <Failed error={q.error} again={() => void q.refetch()} />
  const t = q.data
  const all = t.targets ?? []
  const groups: Record<Show, Target[]> = { sent: all.filter((x) => x.status === 'sent'), open: all.filter((x) => x.status === 'new' || x.status === 'returned'), accepted: all.filter((x) => x.status === 'accepted') }
  const show: Show = picked ?? (groups.sent.length ? 'sent' : groups.open.length ? 'open' : 'accepted')
  const stop = async () => {
    try {
      await cancel.mutateAsync(t.id)
      setSure(false)
      tell('Задание отменили')
    } catch (e) {
      setError(problem(e))
    }
  }
  const copy = () => navigator.clipboard.writeText(groups.open.map((x) => x.title).join('\n')).then(() => tell('Список скопирован'), () => tell('Браузер не дал скопировать'))
  return (
    <>
      <Go to="tasks" className="link back">Все задания</Go>
      <h1>{t.title}</h1>
      <p className={`lead ${t.late ? 'bad' : 'muted'}`}>{t.cancelled ? 'Задание отменили' : `${t.late ? 'Просрочено, срок был' : 'Срок'} ${day(t.dueOn)}`}{REPEAT[t.repeat]}</p>
      {t.body && <p className="body">{t.body}</p>}
      <p className="muted">Дал {t.createdBy}, {when(t.createdAt)}. Задание {EXECUTOR[t.executor]}{t.photo ? ', с фото' : ''}.{t.signalId && <> По <Go to={`voice/${t.signalId}`}>жалобе</Go>.</>}</p>
      <div className="score"><b className="num">{t.accepted + t.waiting} из {t.total}</b> сдали<Progress t={t} /></div>
      <div className="tools">
        <Tabs label="Кого показать" value={show} pick={setPicked} options={[{ id: 'sent', title: 'Проверить', count: groups.sent.length }, { id: 'open', title: 'Не сдали', count: groups.open.length }, { id: 'accepted', title: 'Приняты', count: groups.accepted.length }]} />
        {show === 'open' && groups.open.length > 0 && <button className="btn" onClick={() => void copy()}>Скопировать список</button>}
        {!t.cancelled && t.accepted < t.total && <button className="btn quiet" onClick={() => setSure(true)}>Отменить задание</button>}
      </div>
      {groups[show].length === 0 ? <p className="muted">{show === 'sent' ? 'Отчётов на проверке нет.' : show === 'open' ? 'Сдали все.' : 'Пока ничего не приняли.'}</p> : (
        <ul className="list targets">{groups[show].map((x) => <TargetLine key={x.id} t={t} x={x} view={view} />)}</ul>
      )}
      {sure && (
        <Sheet title="Отменить задание" close={() => setSure(false)}>
          <p>Кто ещё не сдал, больше его не увидит{t.repeat !== 'none' ? ', и повторяться оно не будет' : ''}. Присланные отчёты останутся.</p>
          {error && <p className="bad" role="alert">{error}</p>}
          <div className="actions"><button className="btn danger" disabled={cancel.isPending} onClick={() => void stop()}>Отменить задание</button><button className="btn" onClick={() => setSure(false)}>Оставить</button></div>
        </Sheet>
      )}
    </>
  )
}

function TargetLine({ t, x, view }: { t: Task; x: Target; view: View }) {
  const check = useCheckTarget(view)
  const tell = useTell()
  const [back, setBack] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const answer = async (accept: boolean) => {
    setError('')
    try {
      await check.mutateAsync({ task: t.id, target: x.id, accept, note })
      tell(accept ? 'Отчёт принят' : 'Вернули на доработку')
    } catch (e) {
      setError(problem(e))
    }
  }
  return (
    <li>
      <span className="grow">
        <b>{x.profileId ? <Go to={`pharmacy/${x.profileId}`}>{x.title}</Go> : x.title}</b>
        <small>{STATE[x.status]}{x.doneAt ? `, ${x.doneBy}, ${when(x.doneAt)}` : ''}{x.profileId && x.manager ? `. МАС ${x.manager}` : ''}</small>
        {x.comment && <span className="body">{x.comment}</span>}
        {x.reviewNote && x.status === 'returned' && <span className="bad">Вернули: {x.reviewNote}</span>}
        {x.photos.length > 0 && <span className="photos">{x.photos.map((p, i) => <a key={p} href={p} target="_blank" rel="noreferrer"><img src={p} alt={`Фото ${i + 1}, ${x.title}`} loading="lazy" /></a>)}</span>}
        {back && (
          <span className="lab">Что переделать
            <textarea className="field" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} aria-label="Что переделать" autoFocus />
          </span>
        )}
        {error && <span className="bad" role="alert">{error}</span>}
      </span>
      <span className="actions">
        {x.status === 'sent' && !back && <><button className="btn main" disabled={check.isPending} onClick={() => void answer(true)}>Принять</button><button className="btn" onClick={() => setBack(true)}>Вернуть</button></>}
        {x.status === 'sent' && back && <><button className="btn main" disabled={!note.trim() || check.isPending} onClick={() => void answer(false)}>Вернуть</button><button className="btn" onClick={() => setBack(false)}>Отмена</button></>}
        {x.link && (x.status === 'new' || x.status === 'returned') && !t.cancelled && <a className="link" href={x.link} target="_blank" rel="noreferrer">Страница исполнителя</a>}
      </span>
    </li>
  )
}
