// Made-up figures of listening at the till: what customers asked for and did not get, and how they were spoken to.

import type { Place } from '../api'
import { chance, DAY, iso, pick, staffOf, START, upTo } from './base'

export interface Heard extends Place {
  talks: number
  /** Asked for and left without it. */
  refused: number
  lost: number
  lostBefore: number
  noChange: number
  /** Shares of talks, percent. */
  greeted: number
  offered: number
  rude: number
}
export interface Wanted { id: string; name: string; asked: number; pharmacies: number; lost: number; nearby: number; why: string }
export interface Line { who: 'buyer' | 'staff'; text: string }
export interface Talk extends Place { id: string; at: string; staff: string; seconds: number; topic: string; outcome: 'lost' | 'saved' | 'sold'; amount: number; tip: string; lines: Line[] }

const GOODS: [string, number, number, string][] = [
  ['Жаропонижающее саше №30', 3_220, 1, 'нет на полке'], ['Физраствор 200 мл', 390, 0.95, 'нет на полке'], ['Противовирусное 75 мг №10', 6_500, 0.8, 'нет на полке'],
  ['Капли в нос детские 10 мл', 1_850, 0.75, 'нет нужной дозировки'], ['Антибиотик в суспензии 100 мл', 4_300, 0.62, 'нет нужной дозировки'], ['Витамин D3 капли', 3_900, 0.55, 'нет на полке'],
  ['Тонометр на плечо', 18_900, 0.2, 'убрали с витрины'], ['Магний с B6 №60', 7_400, 0.45, 'дорого, замену не предложили'], ['Спрей для горла 30 мл', 3_600, 0.5, 'нет на полке'], ['Пробиотик детский №10', 5_200, 0.4, 'нет на полке'],
]

const TALKS: Omit<Talk, keyof Place | 'id' | 'at' | 'staff'>[] = [
  { seconds: 33, topic: 'Негде измерить давление', outcome: 'lost', amount: 2_900, tip: 'Вернуть тонометр к кассе: за ним приходят и покупают.', lines: [
    { who: 'buyer', text: 'Давление у вас можно измерить?' }, { who: 'staff', text: 'Нет, тонометр убрали.' }, { who: 'buyer', text: 'А раньше мерили. Ладно, пойду в соседнюю, там и таблетки возьму.' }] },
  { seconds: 36, topic: 'Не горит вывеска', outcome: 'sold', amount: 2_400, tip: 'Покупатель нашёл аптеку случайно. Проверить вывеску вечером.', lines: [
    { who: 'buyer', text: 'Вы работаете? Снаружи темно, вывеска не горит.' }, { who: 'staff', text: 'Работаем, до десяти.' }, { who: 'buyer', text: 'Я два раза мимо прошла. Мне сироп от кашля.' }, { who: 'staff', text: 'Есть, две тысячи четыреста.' }] },
  { seconds: 41, topic: 'На сайте есть, на полке нет', outcome: 'lost', amount: 5_600, tip: 'Остаток не сходится с полкой, товар нужно пересчитать.', lines: [
    { who: 'buyer', text: 'Я на сайте смотрел, у вас есть капли для глаз.' }, { who: 'staff', text: 'По программе одна упаковка, а на полке нет.' }, { who: 'buyer', text: 'Я через весь город ехал.' }, { who: 'staff', text: 'Извините, наверное, продали.' }] },
  { seconds: 34, topic: 'Нет товара, отпустили', outcome: 'lost', amount: 3_220, tip: 'Товар есть в соседней аптеке. Можно было оформить «Заказ покупателю».', lines: [
    { who: 'buyer', text: 'Здравствуйте, жаропонижающее в пакетиках есть?' }, { who: 'staff', text: 'Нет, закончилось.' }, { who: 'buyer', text: 'А когда будет?' }, { who: 'staff', text: 'Не знаю, может, завтра.' }, { who: 'buyer', text: 'Ладно, пойду в другую.' }] },
  { seconds: 52, topic: 'Заказали из соседней аптеки', outcome: 'saved', amount: 8_700, tip: 'Так и нужно: покупатель остался, продажа засчитана фармацевту.', lines: [
    { who: 'buyer', text: 'Мне пробиотик в ампулах, двадцать штук.' }, { who: 'staff', text: 'У нас закончился, но есть в аптеке через две улицы. Привезти курьером или заберёте сами?' }, { who: 'buyer', text: 'А курьером сегодня?' }, { who: 'staff', text: 'Да, до восьми вечера. Оформляю?' }, { who: 'buyer', text: 'Давайте.' }] },
  { seconds: 28, topic: 'Нет сдачи', outcome: 'lost', amount: 1_450, tip: 'Нужен размен на кассе с утра.', lines: [
    { who: 'staff', text: 'С вас тысяча четыреста пятьдесят.' }, { who: 'buyer', text: 'Вот пять тысяч.' }, { who: 'staff', text: 'У меня сдачи нет, картой не можете?' }, { who: 'buyer', text: 'Нет, только наличные. Тогда не надо.' }] },
  { seconds: 46, topic: 'Предложили к покупке', outcome: 'sold', amount: 11_300, tip: 'Хороший пример: вопрос, совет и товар с бонусом.', lines: [
    { who: 'buyer', text: 'Мне антибиотик по рецепту.' }, { who: 'staff', text: 'Есть. Принимайте после еды. Врач назначил что-нибудь для желудка?' }, { who: 'buyer', text: 'Нет, а надо?' }, { who: 'staff', text: 'С антибиотиком обычно берут пробиотик. Есть на десять дней.' }, { who: 'buyer', text: 'Хорошо, возьму.' }] },
  { seconds: 31, topic: 'Грубый ответ', outcome: 'lost', amount: 4_900, tip: 'Поговорить с фармацевтом. Замена подешевле на полке была.', lines: [
    { who: 'buyer', text: 'Дороговато. Есть что-нибудь подешевле?' }, { who: 'staff', text: 'Девушка, цены не я ставлю.' }, { who: 'buyer', text: 'Я просто про замену спросила.' }, { who: 'staff', text: 'Берёте или нет? Там очередь.' }] },
  { seconds: 39, topic: 'Не та дозировка', outcome: 'lost', amount: 4_300, tip: 'Дозировку спрашивали шесть раз за неделю, стоит заказать.', lines: [
    { who: 'buyer', text: 'Суспензия для ребёнка, двести пятьдесят миллиграммов.' }, { who: 'staff', text: 'Есть только сто двадцать пять.' }, { who: 'buyer', text: 'Нам врач именно двести пятьдесят написал.' }, { who: 'staff', text: 'Такой нет.' }] },
]

export function heardIn(places: Place[]): Heard[] {
  return places.filter((p) => p.manager).map((p) => {
    const s = p.profileId * 13
    const talks = 180 + upTo(420, s)
    const refused = Math.round(talks * (0.04 + chance(s + 1) * 0.07))
    const lost = Math.round(refused * (1_700 + chance(s + 2) * 1_600))
    return {
      ...p, talks, refused, lost, lostBefore: Math.round(lost * (0.8 + chance(s + 3) * 0.55)), noChange: upTo(9, s + 4),
      greeted: 58 + upTo(41, s + 5), offered: 18 + upTo(52, s + 6), rude: chance(s + 7) > 0.78 ? 1 + upTo(3, s + 8) : 0,
    }
  })
}

/** The products add up to the same loss as the pharmacies do. */
export function wantedIn(list: Heard[]): Wanted[] {
  const lost = list.reduce((a, h) => a + h.lost, 0)
  const weight = GOODS.reduce((a, [, price, w]) => a + price * w, 0)
  return GOODS.map(([name, price, w, why], i) => {
    const asked = Math.round((lost * w) / weight)
    return { id: String(i), name, why, asked, lost: asked * price, pharmacies: Math.min(asked, Math.max(1, Math.round(list.length * (0.25 + w * 0.5)))), nearby: 60 + upTo(280, i + 5) }
  }).filter((g) => g.asked > 0).sort((a, b) => b.lost - a.lost)
}

export function lostByDay(list: Heard[]): { day: string; lost: number; refused: number }[] {
  const lost = list.reduce((a, h) => a + h.lost, 0)
  const refused = list.reduce((a, h) => a + h.refused, 0)
  const share = Array.from({ length: 7 }, (_, i) => 0.8 + chance(i + 3) * 0.5)
  const all = share.reduce((a, b) => a + b, 0)
  return share.map((s, i) => ({ day: new Date(START - (7 - i) * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Almaty' }), lost: Math.round((lost * s) / all), refused: Math.round((refused * s) / all) }))
}

export function talksIn(places: Place[]): Talk[] {
  const known = places.filter((p) => p.manager)
  const each = known.length <= 1 ? TALKS.length : known.length < 12 ? 2 : 1
  return known.flatMap((p) => {
    if (each === 1 && chance(p.profileId * 5.3) > 0.35) return []
    return Array.from({ length: each }, (_, k): Talk => {
      const seed = p.profileId * 7 + k * 29
      const t = each === TALKS.length ? TALKS[k] : pick(TALKS, seed)
      const midnight = Math.floor(START / DAY) * DAY - upTo(6, seed + 1) * DAY
      // 09:00-20:59 in Almaty (UTC+5) of a day already over.
      const at = midnight - DAY + (4 * 60 + upTo(12 * 60, seed + 2)) * 60_000
      return { ...p, ...t, id: `example-l-${p.profileId}-${k}`, at: iso(at), staff: staffOf(p.profileId, k) }
    })
  }).sort((a, b) => b.at.localeCompare(a.at))
}
