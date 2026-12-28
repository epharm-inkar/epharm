// Made-up cameras and what they noticed. Only the demonstration shows them.

import type { Place } from '../api'
import { chance, iso, pick, staffOf, START, upTo } from './base'

export const SPOTS = { till: 'Касса', hall: 'Торговый зал', door: 'Вход', store: 'Склад' } as const
export type Spot = keyof typeof SPOTS
export type Scene = 'plain' | 'queue' | 'waiting' | 'theft' | 'cash' | 'shelf' | 'fridge' | 'stranger' | 'sign' | 'phone' | 'boxes' | 'late'
export interface AlertKind { id: Scene; spot: Spot; urgent: boolean; title: string; mark: string; text: string; todo: string; weight: number }
export type State = 'new' | 'in_work' | 'done'
export interface Alert extends Place { id: string; kind: AlertKind; at: string; minutes: number; state: State; staff: string; /** Minutes until somebody took it. */ reaction: number }
export interface Camera extends Place { id: string; spot: Spot; online: boolean; alert?: Alert }

export const ALERTS: AlertKind[] = [
  { id: 'queue', spot: 'till', urgent: false, title: 'Очередь больше пяти человек', mark: 'очередь: 6', text: 'Шесть человек ждут уже 7 минут, работает одна касса.', todo: 'Открыть вторую кассу', weight: 1 },
  { id: 'waiting', spot: 'till', urgent: false, title: 'Покупатель ждёт, у кассы никого', mark: 'ждёт 4 мин', text: 'Покупатель стоит у кассы 4 минуты, фармацевта в кадре нет.', todo: 'Позвонить в аптеку', weight: 0.9 },
  { id: 'cash', spot: 'till', urgent: true, title: 'Деньги взяли, чека нет', mark: 'нет чека', text: 'Фармацевт принял наличные, а касса в эту минуту чек не пробила.', todo: 'Сверить кассу и запись', weight: 0.8 },
  { id: 'stranger', spot: 'till', urgent: true, title: 'Посторонний за прилавком', mark: 'не сотрудник', text: 'За прилавок зашёл человек без халата и пробыл там 2 минуты.', todo: 'Выяснить у смены, кто это', weight: 0.5 },
  { id: 'phone', spot: 'till', urgent: false, title: 'Говорит по телефону при покупателе', mark: 'телефон', text: 'Покупатель ждёт у прилавка, фармацевт 3 минуты говорит по телефону.', todo: 'Поговорить со сменой', weight: 0.6 },
  { id: 'theft', spot: 'hall', urgent: true, title: 'Товар положили в сумку', mark: 'в сумку', text: 'Покупатель взял с полки две упаковки, убрал в сумку и пошёл к выходу мимо кассы.', todo: 'Посмотреть запись, сверить остаток', weight: 0.9 },
  { id: 'shelf', spot: 'hall', urgent: false, title: 'Пустое место на полке', mark: 'пусто', text: 'На полке «От простуды» с утра пусто, на складе товар есть.', todo: 'Выложить товар со склада', weight: 1 },
  { id: 'boxes', spot: 'hall', urgent: false, title: 'Коробки в проходе', mark: 'проход закрыт', text: 'Коробки с поставкой стоят в проходе больше часа.', todo: 'Убрать коробки на склад', weight: 0.6 },
  { id: 'sign', spot: 'door', urgent: false, title: 'Вечером не горит вывеска', mark: 'не горит', text: 'На улице темно, а вывеска не включена 40 минут.', todo: 'Включить вывеску или вызвать электрика', weight: 0.5 },
  { id: 'late', spot: 'door', urgent: false, title: 'Открылись позже', mark: 'закрыто в 08:21', text: 'Аптека работает с 08:00, дверь открыли в 08:24. Двое покупателей ушли.', todo: 'Проверить график первой смены', weight: 0.4 },
  { id: 'fridge', spot: 'store', urgent: true, title: 'Холодильник с лекарствами открыт', mark: 'открыт 12 мин', text: 'Дверь холодильника открыта 12 минут, внутри вакцины и инсулин.', todo: 'Закрыть и проверить температуру', weight: 0.5 },
]

const taken = new Map<string, State>()
export const setAlert = (id: string, state: State) => taken.set(id, state)

const total = ALERTS.reduce((a, k) => a + k.weight, 0)
function kindFor(n: number): AlertKind {
  let left = chance(n) * total
  return ALERTS.find((k) => (left -= k.weight) < 0) ?? ALERTS[0]
}

const MINUTE = 60_000
const DAY_MIN = 1_440
/** Minutes of the day in Almaty (UTC+5). */
const clock = (at: number) => Math.floor(at / MINUTE + 300) % DAY_MIN
/** How long ago it happened: a late opening in the morning, a dark sign in the evening, the rest while the pharmacy is open. */
export function agoOf(kind: Scene, s: number, now = START): number {
  const back = (minute: number) => (clock(now) - minute + DAY_MIN) % DAY_MIN || DAY_MIN
  if (kind === 'late') return back(8 * 60 + 21)
  if (kind === 'sign') return back(18 * 60 + 40 + upTo(180, s))
  const ago = 3 + Math.floor(chance(s) ** 1.6 * 1_400)
  const at = (clock(now) - ago + 2 * DAY_MIN) % DAY_MIN
  return ago < 200 || (at >= 8 * 60 && at < 22 * 60) ? ago : back(9 * 60 + upTo(12 * 60, s + 5))
}

/** The last 24 hours, the newest first. */
export function alertsIn(places: Place[]): Alert[] {
  return places.filter((p) => p.manager).flatMap((p) => {
    const used = new Set<Scene>()
    return Array.from({ length: upTo(4, p.profileId * 43) }, (_, k): Alert | null => {
      const s = p.profileId * 53 + k * 17
      const kind = kindFor(s)
      if (used.has(kind.id)) return null
      used.add(kind.id)
      const minutes = agoOf(kind.id, s + 1)
      const reaction = 2 + upTo(kind.urgent ? 9 : 26, s + 2)
      const id = `example-a-${p.profileId}-${kind.id}`
      return { ...p, id, kind, minutes, at: iso(START - minutes * 60_000), reaction, state: taken.get(id) ?? (minutes < 50 ? 'new' : minutes < 200 ? 'in_work' : 'done'), staff: staffOf(p.profileId, k) }
    }).filter((a) => a !== null)
  }).sort((a, b) => a.minutes - b.minutes)
}

export function camerasIn(places: Place[], alerts: Alert[]): Camera[] {
  const spots = Object.keys(SPOTS) as Spot[]
  return places.filter((p) => p.manager).flatMap((p) => spots.map((spot, k): Camera => ({
    ...p, id: `${p.profileId}-${spot}`, spot, online: chance(p.profileId * 71 + k * 7) > 0.015, alert: alerts.find((a) => a.profileId === p.profileId && a.kind.spot === spot && a.state !== 'done'),
  })))
}
export const colourOf = (n: number) => pick(['#5d7f9b', '#8a6f5a', '#6d8a6a', '#7b6a8f', '#a3785a'] as const, n)
