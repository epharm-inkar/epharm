// A new task on one page: what, who does it, whose pharmacies, by when. The number of receivers is counted while choosing.

import { useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useCreateTask, usePeople, usePharmacists, usePreview, type Audience, type Executor, type Me, type Repeat, type View } from '../api'
import { addDays, day, plural, today, weekday } from '../format'
import { headOf } from '../groups'
import { Go, useGo } from '../nav'
import { Title } from '../parts'
import { problem } from '../session'
import { Skeleton, Tabs, useTell } from '../ui'

const NOBODY: Audience = { divisions: [], managers: [], cities: [], pharmacies: [], pharmacists: [] }
const EXECUTORS: { id: Executor; title: string; text: string }[] = [
  { id: 'pharmacist', title: 'Фармацевты лично', text: 'отчитывается каждый' },
  { id: 'pharmacy', title: 'Аптека целиком', text: 'один отчёт от аптеки' },
  { id: 'manager', title: 'МАС', text: 'менеджеры аптечной сети' },
  { id: 'division', title: 'Дивизионеры', text: 'руководители дивизионов' },
]
const REPEATS: { id: Repeat; title: string }[] = [{ id: 'none', title: 'Один раз' }, { id: 'weekly', title: 'Каждую неделю' }, { id: 'monthly', title: 'Каждый месяц' }]
type By = 'all' | 'divisions' | 'managers' | 'cities' | 'pharmacies' | 'pharmacists'

export function NewTask({ view, me }: { view: View; me: Me }) {
  const [sp] = useSearchParams()
  const go = useGo()
  const tell = useTell()
  const people = usePeople()
  const create = useCreateTask(view)
  const given = (sp.get('pharmacy') ?? '').split(',').map(Number).filter((n) => n > 0)
  const [title, setTitle] = useState(sp.get('title') ?? '')
  const [body, setBody] = useState(sp.get('body') ?? '')
  const [executor, setExecutor] = useState<Executor>('pharmacist')
  const [by, setBy] = useState<By>(given.length ? 'pharmacies' : 'all')
  const [audience, setAudience] = useState<Audience>({ ...NOBODY, pharmacies: given })
  const [due, setDue] = useState(addDays(today(), 3))
  const [repeat, setRepeat] = useState<Repeat>('none')
  const [photo, setPhoto] = useState(true)
  const [left, setLeft] = useState(false)
  const [error, setError] = useState('')
  const chosen: Audience = useMemo(() => (by === 'all' ? NOBODY : { ...NOBODY, [by]: audience[by] }), [by, audience])
  const nothing = by !== 'all' && chosen[by].length === 0
  const preview = usePreview(view, executor, chosen)

  const executors = EXECUTORS.filter((e) => view.role === 'director' || e.id === 'pharmacy' || e.id === 'pharmacist' || (view.role === 'division' && e.id === 'manager'))
  const options: { id: By; title: string }[] = [
    { id: 'all', title: view.role === 'director' ? 'Вся сеть' : 'Все мои аптеки' },
    ...(view.role === 'director' ? [{ id: 'divisions' as const, title: 'Дивизионы' }] : []),
    ...(view.role === 'director' || view.role === 'division' ? [{ id: 'managers' as const, title: 'МАС' }] : []),
    { id: 'cities', title: 'Города' },
    { id: 'pharmacies', title: 'Аптеки' },
    ...(executor === 'pharmacist' ? [{ id: 'pharmacists' as const, title: 'По фамилиям' }] : []),
  ]
  const n = nothing ? 0 : (preview.data?.receivers ?? 0)
  const titleBad = title.trim().length < 3

  const take = (id: Executor) => {
    setExecutor(id)
    if (id !== 'pharmacist' && by === 'pharmacists') setBy('all')
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setLeft(true)
    if (titleBad || n === 0) return
    setError('')
    try {
      const task = await create.mutateAsync({ title: title.trim(), body: body.trim(), executor, audience: chosen, dueOn: due, repeat, photo, signalId: sp.get('signal') })
      tell(me.delivery ? 'Задание отправлено' : 'Задание записано. Тестовый режим: людям не ушло')
      go(`tasks/${task.id}`, true)
    } catch (err) {
      setError(problem(err))
    }
  }

  return (
    <>
      <Go to="tasks" className="link back">Все задания</Go>
      <Title help="tasks">Новое задание</Title>
      <form className="form" onSubmit={(e) => void submit(e)} noValidate>
        <label className="lab">Что сделать
          <input className="field" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} onBlur={() => setLeft(true)} placeholder="Сфотографировать витрину с витаминами" aria-invalid={left && titleBad} />
          {left && titleBad && <span className="bad">Напишите, что сделать</span>}
        </label>
        <label className="lab">Подробности, если нужны
          <textarea className="field" rows={3} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} placeholder="Как должно получиться, на что смотреть" />
        </label>
        <fieldset>
          <legend>Кто выполняет</legend>
          <div className="roles">{executors.map((x) => (
            <label key={x.id} className={x.id === executor ? 'role on' : 'role'}><input type="radio" name="executor" checked={x.id === executor} onChange={() => take(x.id)} /><span><b>{x.title}</b><small>{x.text}</small></span></label>
          ))}</div>
        </fieldset>
        <fieldset>
          <legend>{executor === 'pharmacy' ? 'Каким аптекам' : executor === 'pharmacist' ? 'Каким фармацевтам' : 'По каким аптекам выбрать людей'}</legend>
          <Tabs label="Как выбрать" value={by} options={options} pick={setBy} />
          {by !== 'all' && (people.data ? <Choose key={by} by={by} view={view} audience={audience} set={setAudience} /> : <Skeleton rows={3} />)}
        </fieldset>
        <fieldset>
          <legend>Срок</legend>
          <div className="tools">
            <Tabs label="Быстрый выбор срока" value={due} pick={setDue} options={[1, 3, 7].map((k) => ({ id: addDays(today(), k), title: k === 1 ? 'Завтра' : `Через ${k} ${plural(k, 'день', 'дня', 'дней')}` }))} />
            <input className="field date" type="date" min={today()} value={due} onChange={(e) => e.target.value && setDue(e.target.value)} aria-label="Дата срока" />
          </div>
          <span className="muted">{weekday(due)}, {day(due)}</span>
        </fieldset>
        <fieldset><legend>Повторять</legend><Tabs label="Повторять" value={repeat} options={REPEATS} pick={setRepeat} /></fieldset>
        <label className="check"><input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} /> Нужно фото в отчёте</label>
        <div className="send">
          <p aria-live="polite">
            {nothing ? <span className={left ? 'bad' : 'muted'}>Выберите, кому задание</span> : preview.isPending ? 'Считаю получателей…' : (
              <><b>Получат: {n} {executor === 'pharmacy' ? plural(n, 'аптека', 'аптеки', 'аптек') : plural(n, 'человек', 'человека', 'человек')}</b>
                <span className="muted clip">{preview.data?.names.join(' · ')}{n > (preview.data?.names.length ?? 0) ? ' …' : ''}</span></>
            )}
          </p>
          {error && <p className="bad" role="alert">{error}</p>}
          <button className="btn main" disabled={create.isPending}>{create.isPending ? 'Отправляю…' : 'Дать задание'}</button>
        </div>
      </form>
    </>
  )
}

function Choose({ by, view, audience, set }: { by: Exclude<By, 'all'>; view: View; audience: Audience; set: (a: Audience) => void }) {
  const people = usePeople().data!
  const [q, setQ] = useState('')
  const staff = usePharmacists(view, by === 'pharmacists')
  const all = useMemo(() => {
    if (by === 'pharmacists') return (staff.data?.people ?? []).map((p) => ({ id: p.id as number | string, title: p.name, sub: `№ ${p.profileId}, ${[p.city, p.address].filter(Boolean).join(', ')}` }))
    const mine = people.pharmacies.filter((p) =>
      view.role === 'division' ? String(p.division) === view.id : view.role === 'manager' ? p.manager === view.id : view.role === 'pharmacy' ? String(p.profileId) === view.id : true)
    if (by === 'pharmacies') return mine.map((p) => ({ id: p.profileId as number | string, title: `№ ${p.profileId}`, sub: [p.city, p.address].filter(Boolean).join(', ') }))
    const groups = new Map<number | string, typeof mine>()
    for (const p of mine) {
      const k = by === 'divisions' ? p.division : by === 'managers' ? p.manager : p.city
      if (k === null || k === '') continue
      groups.set(k, [...(groups.get(k) ?? []), p])
    }
    return [...groups].map(([id, g]) => ({ id, title: by === 'divisions' ? headOf(g) || `Дивизион ${id}` : String(id), sub: `${by === 'divisions' ? `дивизион ${id}, ` : ''}${g.length} апт.` })).sort((a, b) => (by === 'cities' ? parseInt(b.sub) - parseInt(a.sub) : a.title.localeCompare(b.title, 'ru')))
  }, [by, people, view, staff.data])
  const chosen = audience[by] as (number | string)[]
  const need = q.trim().toLowerCase()
  const found = all.filter((o) => !need || `${o.title} ${o.sub}`.toLowerCase().includes(need))
  // The chosen stay on top, so that a choice made by searching is not lost from sight.
  const list = [...all.filter((o) => chosen.includes(o.id)), ...found.filter((o) => !chosen.includes(o.id))].slice(0, 80)
  const flip = (id: number | string) => set({ ...audience, [by]: chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id] })
  if (by === 'pharmacists' && staff.isPending) return <Skeleton rows={3} />
  return (
    <div className="choose">
      {all.length > 8 && <input className="field" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти" aria-label="Найти в списке" />}
      <ul>
        {list.map((o) => (
          <li key={o.id}><label className="check"><input type="checkbox" checked={chosen.includes(o.id)} onChange={() => flip(o.id)} /><span><b>{o.title}</b><small>{o.sub}</small></span></label></li>
        ))}
      </ul>
      {list.length === 80 && <p className="muted">Показаны первые 80, остальное найдите поиском.</p>}
      {!found.length && <p className="muted">Ничего не нашлось.</p>}
    </div>
  )
}
