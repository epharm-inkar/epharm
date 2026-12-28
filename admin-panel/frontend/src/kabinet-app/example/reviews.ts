// Made-up texts under the real number of 2GIS reviews: as many a month and as many bad ones as each pharmacy has there.

import type { Pharmacy, Review, Reviews } from '../api'
import { chance, CUSTOMERS, DAY, HOUR, iso, pick, START, upTo } from './base'

const BAD: { topic: string; text: string; answer: string }[] = [
  { topic: 'Очередь', text: 'Одна касса на всю аптеку, вечером очередь до двери. Стоял двадцать минут за одной упаковкой.', answer: 'Простите за ожидание. С 17 до 20 теперь работают две кассы, приходите, проверим вместе.' },
  { topic: 'Нет товара', text: 'Третий раз прихожу за одним и тем же, и третий раз «нет в наличии». Когда привезут, никто не знает.', answer: 'Нам жаль, что пришлось ходить зря. Фармацевт может сразу заказать товар из соседней аптеки: самовывозом или курьером.' },
  { topic: 'Грубость', text: 'Фармацевт разговаривает так, будто я мешаю работать. На вопрос про замену просто пожала плечами.', answer: 'Простите, так быть не должно. Мы поговорили с сотрудницей. Напишите нам, пожалуйста, поможем подобрать замену.' },
  { topic: 'Цены', text: 'На сайте одна цена, в аптеке другая, на кассе третья. Приходится каждый раз проверять чек.', answer: 'Спасибо, что написали. Ценники в этой аптеке обновили, разницу вернём по чеку.' },
  { topic: 'Нет сдачи', text: 'Вечно нет сдачи, предлагают добрать пластырем или аскорбинкой.', answer: 'Вы правы, так нельзя. Размен завезли и теперь проверяем его каждое утро.' },
  { topic: 'Режим работы', text: 'Указано, что работает до 22, а в половине десятого уже закрыто.', answer: 'Простите, что пришли зря. С аптекой разобрались, она работает до 22:00.' },
]
const GOOD: { topic: string; text: string }[] = [
  { topic: 'Вежливость', text: 'Очень внимательный фармацевт: объяснила, как принимать, и предложила аналог дешевле.' },
  { topic: 'Есть всё', text: 'Нашла здесь то, чего не было в трёх других аптеках. Спасибо!' },
  { topic: 'Быстро', text: 'Заказал на сайте, забрал через полчаса. Удобно.' },
  { topic: 'Вежливость', text: 'Ночью приехали с ребёнком, всё подсказали спокойно и по делу.' },
  { topic: 'Есть всё', text: '' },
]

const drafts = new Map<string, string>()
const sent = new Map<string, string>()
const disputes = new Map<string, string>()
export const disputeReview = (id: string, reason: string) => disputes.set(id, reason)
export const answerReview = (id: string, text: string) => sent.set(id, text)

export function exampleReviews(list: Pharmacy[]): Review[] {
  return list.flatMap((p) => {
    const n = p.rating?.reviewsMonth ?? 0
    const negative = Math.min(n, p.rating?.negativeMonth ?? 0)
    return Array.from({ length: n }, (_, i): Review => {
      const seed = p.profileId * 23 + i * 11
      const bad = i < negative
      const kind = bad ? pick(BAD, seed) : pick(GOOD, seed)
      const id = `example-r-${p.profileId}-${i}`
      const answer = sent.get(id) ?? (chance(seed + 1) < (bad ? 0.72 : 0.5) ? (bad ? (kind as (typeof BAD)[number]).answer : 'Спасибо за добрые слова, передали их аптеке!') : '')
      return {
        id, profileId: p.profileId, place: [p.city, p.address].filter(Boolean).join(', '), manager: p.manager, author: pick(CUSTOMERS, seed + 2),
        rating: bad ? 1 + upTo(2, seed + 3) : 4 + (chance(seed + 3) > 0.25 ? 1 : 0), text: kind.text, topics: [kind.topic],
        disputed: disputes.get(id) ?? (bad && chance(seed + 6) < 0.06 ? 'Отзыв о другой аптеке' : undefined),
        createdAt: iso(START - upTo(29, seed + 4) * DAY - upTo(12, seed + 5) * HOUR), answered: Boolean(answer), answer, draft: answer ? '' : (drafts.get(id) ?? ''), canReply: true, url: '',
      }
    })
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function draftReview(list: Pharmacy[], id: string): Review | undefined {
  const r = exampleReviews(list).find((x) => x.id === id)
  if (!r) return undefined
  const kind = BAD.find((k) => k.topic === r.topics[0])
  const draft = `${r.author}, здравствуйте! ${kind?.answer ?? 'Спасибо за отзыв, нам важно ваше мнение.'}`
  drafts.set(id, draft)
  return { ...r, draft }
}

export function exampleReviewsPage(list: Pharmacy[], filter: string): Reviews {
  const all = exampleReviews(list)
  const bad = all.filter((r) => r.rating <= 2)
  const waiting = bad.filter((r) => !r.answered)
  const items = filter === 'waiting' ? waiting : filter === 'negative' ? bad : all
  const topics = new Map<string, number>()
  for (const r of bad) topics.set(r.topics[0], (topics.get(r.topics[0]) ?? 0) + 1)
  return {
    status: { connected: true, syncedAt: iso(START - HOUR / 2), error: null, ratingsAt: null }, total: items.length, waiting: waiting.length, items,
    summary: {
      month: all.length, bad: bad.length, answered: bad.length - waiting.length, answerHours: 6,
      topics: [...topics].map(([title, count]) => ({ title, count })).sort((a, b) => b.count - a.count),
    },
  }
}
