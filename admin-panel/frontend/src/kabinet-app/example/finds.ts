// Made-up findings of listening: what is wrong in a pharmacy and stands in no report, in the words of a customer.

import type { Place } from '../api'
import { chance, MODEL, upTo } from './base'

export const AREAS = { shop: 'Аптека', till: 'Касса', stock: 'Товар', staff: 'Работа фармацевта', risk: 'Риск' } as const
export type Area = keyof typeof AREAS
export interface Kind {
  id: string
  area: Area
  title: string
  quote: string
  /** What it leads to, for the manager who reads it. */
  why: string
  todo: string
  /** How often it is met, and about how much a week it costs a pharmacy; 0: not about money. */
  share: number
  cost: number
}
export interface Find extends Place { id: string; kind: Kind; times: number; days: number; lost: number }

export const KINDS: Kind[] = [
  { id: 'sign', area: 'shop', title: 'Вечером не горит вывеска', quote: 'Я два раза мимо прошла, думала, вы закрыты', why: 'после шести покупателей заметно меньше, чем у соседних аптек', todo: 'Вызвать электрика, прислать фото вывески вечером', share: 0.09, cost: 64_000 },
  { id: 'pressure', area: 'shop', title: 'Негде измерить давление', quote: 'Раньше у вас мерили, теперь в соседнюю хожу, там и лекарства беру', why: 'пожилые покупатели уходят к соседям вместе с покупкой', todo: 'Вернуть тонометр к кассе и повесить табличку', share: 0.12, cost: 48_000 },
  { id: 'late', area: 'shop', title: 'Открываются позже, чем написано', quote: 'С восьми стою, а вы только подошли', why: 'первый разговор на кассе начинается через 20 минут после открытия', todo: 'Проверить график первой смены', share: 0.06, cost: 22_000 },
  { id: 'ramp', area: 'shop', title: 'С коляской не зайти', quote: 'Можно мне сюда вынести? Я с ребёнком, у вас ступеньки', why: 'мамы с колясками покупают через дверь или уходят', todo: 'Поставить съёмный пандус или кнопку вызова', share: 0.05, cost: 18_000 },
  { id: 'phone', area: 'shop', title: 'До аптеки не дозвониться', quote: 'Полчаса звонила, никто трубку не берёт', why: 'приходят узнать то, что можно было сказать по телефону, часть не приходит', todo: 'Проверить номер в 2ГИС и кто отвечает на звонки', share: 0.08, cost: 15_000 },
  { id: 'change', area: 'till', title: 'С утра нет размена', quote: 'Опять сдачи нет? Тогда ничего не надо', why: 'уходят покупатели с наличными, чаще пенсионеры', todo: 'Завозить размен к открытию', share: 0.2, cost: 39_000 },
  { id: 'qr', area: 'till', title: 'Оплата по QR зависает', quote: 'Третий раз сканирую, не проходит', why: 'очередь встаёт на пять минут, люди бросают покупку', todo: 'Заявка в поддержку: терминал или интернет', share: 0.08, cost: 31_000 },
  { id: 'bonus', area: 'till', title: 'Бонусы не списываются', quote: 'Мне обещали бонусы, а вы говорите, не работает', why: 'фармацевт не знает, как их списать, покупатель уходит недовольный', todo: 'Показать смене, как списывать бонусы', share: 0.11, cost: 12_000 },
  { id: 'site', area: 'stock', title: 'На сайте есть, на полке нет', quote: 'На сайте написано, что есть. Я с другого конца города ехал', why: 'остаток в программе не сходится с полкой', todo: 'Пересчитать товар и поправить остаток', share: 0.13, cost: 27_000 },
  { id: 'clinic', area: 'stock', title: 'Поликлиника рядом назначает то, чего у нас нет', quote: 'Врач всем этот сироп пишет, а у вас его никогда нет', why: 'один и тот же товар спрашивают с листком от врача, и все уходят без него', todo: 'Добавить товар в заявку аптеки', share: 0.1, cost: 83_000 },
  { id: 'split', area: 'stock', title: 'Не продают поштучно', quote: 'Мне одну ампулу, зачем мне десять', why: 'программа не делит упаковку, хотя по правилам можно', todo: 'Включить деление упаковки в карточке товара', share: 0.09, cost: 14_000 },
  { id: 'rival', area: 'stock', title: 'Рядом открылись дешевле', quote: 'Через дорогу новая аптека, там на триста тенге меньше', why: 'сравнивают одни и те же 10-15 товаров', todo: 'Сверить цены на эти товары с соседями', share: 0.07, cost: 72_000 },
  { id: 'program', area: 'staff', title: 'Товар по акции не предлагают', quote: 'А у вас что-нибудь по скидке есть? Нет, ничего', why: 'акция идёт третью неделю, на кассе о ней сказали один раз', todo: 'Напомнить смене об акции и повесить список у кассы', share: 0.18, cost: 35_000 },
  { id: 'busy', area: 'staff', title: 'Говорят по телефону при покупателе', quote: 'Девушка, вы меня вообще слышите?', why: 'покупатель ждёт у кассы больше двух минут', todo: 'Поговорить со сменой', share: 0.07, cost: 9_000 },
  { id: 'shifts', area: 'risk', title: 'Про рецепт в разные смены отвечают по-разному', quote: 'Вчера мне сказали одно, сегодня другое', why: 'риск при проверке и споры у кассы', todo: 'Одна памятка о рецептах для всех смен', share: 0.12, cost: 0 },
]

/** What the model pharmacy is told about, the most telling first. */
const OF_MODEL = ['pressure', 'sign', 'change', 'clinic', 'shifts', 'bonus']

export function findsIn(places: Place[]): Find[] {
  return places.filter((p) => p.manager).flatMap((p) => KINDS.flatMap((kind, k): Find[] => {
    const s = p.profileId * 31 + k * 101
    if (p.profileId === MODEL ? !OF_MODEL.includes(kind.id) : chance(s) > kind.share) return []
    const days = 2 + upTo(5, s + 1)
    return [{ ...p, id: `example-f-${p.profileId}-${kind.id}`, kind, days, times: days + upTo(14, s + 2), lost: Math.round((kind.cost * (0.6 + chance(s + 3) * 0.8)) / 100) * 100 }]
  })).sort((a, b) => b.lost - a.lost)
}

/** The costliest of every kind first, then the second ones: a list where the neighbours differ. */
export function mixed(list: Find[]): Find[] {
  const seen = new Map<Kind, number>()
  const turn = new Map(list.map((f) => { const n = seen.get(f.kind) ?? 0; seen.set(f.kind, n + 1); return [f, n] as const }))
  return [...list].sort((a, b) => (turn.get(a) ?? 0) - (turn.get(b) ?? 0) || b.lost - a.lost)
}

/** The kinds met in these pharmacies, the widest spread first. */
export function kindsOf(list: Find[]): { kind: Kind; pharmacies: number; lost: number }[] {
  return KINDS.map((kind) => {
    const of = list.filter((f) => f.kind === kind)
    return { kind, pharmacies: of.length, lost: of.reduce((a, f) => a + f.lost, 0) }
  }).filter((x) => x.pharmacies > 0).sort((a, b) => b.pharmacies - a.pharmacies || b.lost - a.lost)
}
