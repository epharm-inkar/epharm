// Made-up tasks of the view: some in time, some late, some waiting to be checked. A task given during a show joins them.

import type { Audience, Executor, Place, Target, Task, TaskDraft } from '../api'
import { headOf } from '../groups'
import { addDays, today } from '../format'
import { chance, DAY, HOUR, iso, staffOf, START, upTo } from './base'
import { shelfPicture } from './merch'

interface Plan { id: string; title: string; body: string; executor: Executor; due: number; photo?: string; by: string; share: number; done: number; sent: number; note: string }
const PLANS: Plan[] = [
  { id: 'example-t-1', title: 'Сфотографировать новогоднюю витрину', body: 'Одно фото витрины целиком и одно с ценниками. Набор витаминов и крем для рук на уровне глаз.', executor: 'pharmacy', due: 1, photo: 'Новогодняя витрина', by: 'Отдел мерчандайзинга', share: 1, done: 0.55, sent: 0.75, note: 'Готово, ценники поменяли' },
  { id: 'example-t-2', title: 'Проверить сроки годности детских сиропов', body: 'Снять с полки всё, что заканчивается до февраля, и написать, сколько сняли.', executor: 'pharmacy', due: -1, by: 'Директор сети', share: 0.5, done: 0.7, sent: 0.82, note: 'Проверили, сняли 2 упаковки' },
  { id: 'example-t-3', title: 'Предлагать заказ из соседней аптеки, если товара нет', body: 'За неделю оформить хотя бы один заказ покупателю.', executor: 'pharmacist', due: 4, by: 'Директор сети', share: 0.6, done: 0.3, sent: 0.45, note: 'Оформила два заказа' },
  { id: 'example-t-4', title: 'Завезти размен туда, где нечем дать сдачу', body: 'Список аптек взят из прослушки: покупатели уходят из-за сдачи.', executor: 'manager', due: 0, by: 'Дивизионер', share: 0.5, done: 0.4, sent: 0.6, note: 'Размен завезли во все аптеки' },
  { id: 'example-t-5', title: 'Ответить на плохие отзывы в 2ГИС', body: 'Ответ готов в кабинете, проверьте и опубликуйте.', executor: 'manager', due: 2, by: 'Дивизионер', share: 0.7, done: 0.35, sent: 0.5, note: 'Ответила на все' },
  { id: 'example-t-6', title: 'Разобрать, почему упали продажи', body: 'По каждой аптеке с падением больше 10% одна причина и одно действие.', executor: 'division', due: 3, by: 'Директор сети', share: 1, done: 0.3, sent: 0.5, note: 'Причины и план по аптекам приложила' },
  { id: 'example-t-7', title: 'Обновить ценники на полке «От простуды»', body: '', executor: 'pharmacy', due: -4, photo: 'От простуды', by: 'Отдел мерчандайзинга', share: 0.8, done: 1, sent: 1, note: 'Обновили' },
]

const checks = new Map<string, { status: Target['status']; note: string }>()
const cancelled = new Set<string>()
const given: { task: Omit<Task, 'targets' | 'total' | 'accepted' | 'waiting' | 'late' | 'cancelled'>; audience: Audience }[] = []

export const checkTarget = (id: string, accept: boolean, note = '') => checks.set(id, { status: accept ? 'accepted' : 'returned', note })
export const cancelTask = (id: string) => cancelled.add(id)

const blank = (id: string, title: string, p?: Place): Target => ({
  id, title, profileId: p?.profileId ?? null, manager: p?.manager ?? '', status: 'new', comment: '', photos: [], doneBy: '', doneAt: null, reviewNote: '', reviewedBy: '', link: null,
})

function receivers(task: string, executor: Executor, places: Place[]): Target[] {
  if (executor === 'pharmacy') return places.map((p) => blank(`${task}:${p.profileId}`, `№ ${p.profileId}, ${[p.city, p.address].filter(Boolean).join(', ')}`, p))
  if (executor === 'pharmacist') return places.map((p) => blank(`${task}:${p.profileId}`, `${staffOf(p.profileId)}, № ${p.profileId}`, p))
  if (executor === 'manager') return [...new Set(places.map((p) => p.manager))].map((m) => blank(`${task}:${m}`, `МАС ${m}`))
  const heads = new Map<number, Place[]>()
  for (const p of places) if (p.division !== null) heads.set(p.division, [...(heads.get(p.division) ?? []), p])
  return [...heads].map(([n, list]) => blank(`${task}:${n}`, `${headOf(list) || 'Дивизионер'}, дивизион ${n}`))
}

function closed(task: Omit<Task, 'targets' | 'total' | 'accepted' | 'waiting' | 'late' | 'cancelled'>, targets: Target[]): Task {
  const list = targets.map((t) => {
    const c = checks.get(t.id)
    return c ? { ...t, status: c.status, reviewNote: c.note } : t
  })
  const accepted = list.filter((t) => t.status === 'accepted').length
  const waiting = list.filter((t) => t.status === 'sent').length
  return { ...task, targets: list, total: list.length, accepted, waiting, cancelled: cancelled.has(task.id), late: !cancelled.has(task.id) && accepted + waiting < list.length && task.dueOn < today() }
}

export function exampleTasks(places: Place[]): Task[] {
  const known = places.filter((p) => p.manager)
  if (!known.length) return []
  const planned = PLANS.map((plan, n) => {
    const some = known.filter((p) => plan.share === 1 || chance(p.profileId * 3 + n) < plan.share)
    const targets = receivers(plan.id, plan.executor, some.length ? some : known.slice(0, 1)).map((t, i): Target => {
      const luck = chance((t.profileId ?? i + 1) * 11 + n * 5)
      const status = luck < plan.done ? 'accepted' : luck < plan.sent ? 'sent' : 'new'
      if (status === 'new') return t
      return {
        ...t, status, comment: plan.note, doneBy: t.profileId ? staffOf(t.profileId) : t.title.replace(/^МАС |, дивизион.*$/g, ''), doneAt: iso(START - (2 + upTo(40, i + n)) * HOUR),
        photos: plan.photo ? [shelfPicture(plan.photo, [])] : [],
      }
    })
    return closed({ id: plan.id, title: plan.title, body: plan.body, executor: plan.executor, dueOn: addDays(today(), plan.due), repeat: 'none', photo: Boolean(plan.photo), signalId: null, createdBy: plan.by, createdAs: '', createdAt: iso(START - (4 - Math.min(0, plan.due)) * DAY) }, targets)
  })
  const mine = given.map(({ task, audience: a }) => {
    const chosen = known.filter((p) => a.pharmacies.includes(p.profileId) || a.managers.includes(p.manager) || (p.division !== null && a.divisions.includes(p.division)) || a.cities.includes(p.city))
    return closed(task, receivers(task.id, task.executor, chosen))
  }).filter((t) => t.total > 0)
  return [...mine, ...planned]
}

export function giveTask(draft: TaskDraft, by: string, places: Place[]): Task {
  const everyone = ![draft.audience.divisions, draft.audience.managers, draft.audience.cities, draft.audience.pharmacies].some((l) => l.length)
  // People chosen by name are not known to the example: their task goes to the pharmacies of the view.
  const audience = everyone ? { ...draft.audience, pharmacies: places.map((p) => p.profileId).slice(0, Math.max(1, draft.audience.pharmacists.length || places.length)) } : draft.audience
  const task = { id: `example-t-new-${given.length + 1}`, title: draft.title, body: draft.body, executor: draft.executor, dueOn: draft.dueOn, repeat: draft.repeat, photo: draft.photo, signalId: draft.signalId, createdBy: by, createdAs: '', createdAt: iso(Date.now()) }
  given.unshift({ task, audience })
  return exampleTasks(places).find((t) => t.id === task.id) ?? closed(task, [])
}
