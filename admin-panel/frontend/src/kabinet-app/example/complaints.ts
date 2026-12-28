// Made-up complaints: who is asked, who took them, what was done.

import type { Complaint, Place } from '../api'
import { chance, CUSTOMERS, HOUR, iso, MODEL, pick, staffOf, START, upTo } from './base'

const KINDS: { topic: string; text: string; urgent?: boolean; done: string }[] = [
  { topic: 'Просроченный товар', text: 'Купила детский сироп от кашля, дома увидела, что срок годности закончился месяц назад. Проверьте полку и верните деньги.', urgent: true, done: 'Деньги вернули, партию сняли с полки, сроки в аптеке перепроверили.' },
  { topic: 'Выдали не ту дозировку', text: 'Просил таблетки 5 мг, выдали 10 мг. Хорошо, что жена заметила до приёма.', urgent: true, done: 'Заменили товар, извинились. С фармацевтом разобрали, как сверять дозировку.' },
  { topic: 'Нагрубили на кассе', text: 'Спросила про замену подешевле, в ответ услышала «не нравится, идите в другую аптеку». Больше не приду.', done: 'Поговорили с фармацевтом, покупательнице позвонили и извинились.' },
  { topic: 'Долгая очередь', text: 'Стоял 25 минут, работала одна касса из двух, хотя второй сотрудник был в зале.', done: 'Поменяли график: с 17 до 20 работают две кассы.' },
  { topic: 'Цена выше, чем на сайте', text: 'На сайте препарат стоил 3 450 тенге, на кассе пробили 4 100. Почему цены разные?', done: 'Разницу вернули, ценник в аптеке обновили.' },
  { topic: 'Нет сдачи', text: 'Третий раз за неделю не могут дать сдачу с пяти тысяч. Предложили взять пластырь.', done: 'Завезли размен, теперь его проверяют каждое утро.' },
  { topic: 'Заказ не собрали', text: 'Оформила самовывоз, пришло «готов к выдаче». Приехала, а в аптеке о заказе не знают.', done: 'Заказ нашли и отдали, покупательнице вернули доставку.' },
  { topic: 'Аптека закрылась раньше', text: 'Написано до 22:00, в 21:35 дверь уже закрыта, внутри свет и люди.', done: 'Проверили по камерам, с заведующей поговорили.' },
  { topic: 'Не вернули деньги', text: 'Заказ отменили сами, потому что товара не оказалось. Прошла неделя, денег на карте нет.', done: 'Возврат провели, чек отправили покупателю.' },
]

type Status = Complaint['signal']['status']
const changes = new Map<string, { status: Status; note: string; by: string; at: string }[]>()

export function changeComplaint(id: string, status: Status, note = '', by = 'Вы') {
  changes.set(id, [...(changes.get(id) ?? []), { status, note, by, at: iso(Date.now()) }])
}

export function exampleComplaints(places: Place[]): Complaint[] {
  return places.flatMap((p) => {
    if (!p.manager || (p.profileId !== MODEL && chance(p.profileId * 3.7) > 0.17)) return []
    const seed = p.profileId * 17
    const kind = pick(KINDS, seed)
    const luck = p.profileId === MODEL ? 0.5 : chance(seed + 2)
    const first: Status = luck < 0.38 ? 'new' : luck < 0.66 ? 'in_work' : 'resolved'
    const hours = first === 'new' ? 1 + upTo(kind.urgent ? 3 : 30, seed + 3) : first === 'in_work' ? 3 + upTo(kind.urgent ? 6 : 44, seed + 3) : 30 + upTo(500, seed + 3)
    const received = START - hours * HOUR
    const id = `example-c-${p.profileId}`
    const history: Complaint['signal']['history'] = [{ at: iso(received), by: pick(CUSTOMERS, seed + 4), status: 'new', note: 'Написали боту' }]
    if (first !== 'new') history.push({ at: iso(received + Math.min(2, hours / 2) * HOUR), by: p.manager, status: 'in_work', note: 'Взяли в работу, позвонили в аптеку' })
    if (first === 'resolved') history.push({ at: iso(received + (4 + upTo(20, seed + 5)) * HOUR), by: p.manager, status: 'resolved', note: kind.done })
    history.push(...(changes.get(id) ?? []))
    const last = history[history.length - 1]
    const status = last.status as Status
    return [{
      signal: {
        id, source: pick(['site', 'instagram', 'site', 'google'], seed + 6), profileId: p.profileId, place: [p.city, p.address].filter(Boolean).join(', '),
        receivedAt: iso(received), topic: kind.topic, text: kind.text, status, resolution: status === 'resolved' ? (last.note ?? '') : '',
        updatedBy: last.by ?? '', updatedAt: last.at ?? iso(received), history,
      },
      urgent: Boolean(kind.urgent), manager: p.manager, division: p.division, hours, tasks: [], pharmacist: staffOf(p.profileId, seed % 2),
    }]
  }).sort((a, b) => a.hours - b.hours)
}
