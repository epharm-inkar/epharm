// Demo examples for the studio (INK-542): reviews from 2GIS, Google, Instagram and the site, and in-store listening.
// Nothing here is a real person or a real review: the texts are written for the demo and are laid onto the
// pharmacies of the chosen view, so the story stays the same when the viewer switches divisions.

import type { HelperPharmacy } from './api'
import { growth } from './format'

export type ReviewSource = '2gis' | 'google' | 'instagram' | 'site'
export type ReviewStatus = 'new' | 'in_work' | 'resolved'

export interface DemoReview {
  id: string
  source: ReviewSource
  rating: number
  topic: string
  text: string
  pharmacy: string
  city: string
  manager: string
  hoursAgo: number
  status: ReviewStatus
  resolution: string
  answerHours: number | null
}

export interface DialogLine {
  who: 'client' | 'pharmacist'
  text: string
  mark?: { ok: boolean; note: string }
}

export interface DemoSession {
  pharmacy: string
  city: string
  pharmacist: string
  live: boolean
  promo: number
  upsell: number
  polite: number
}

export interface DemoListening {
  sessions: DemoSession[]
  dialog: { pharmacy: string; city: string; pharmacist: string; lines: DialogLine[]; advice: string }
  scores: { promo: number; upsell: number; polite: number }
  advice: string[]
}

export const SOURCE_LABEL: Record<ReviewSource, string> = {
  '2gis': '2ГИС',
  google: 'Google',
  instagram: 'Instagram',
  site: 'Сайт',
}

/** Small deterministic generator: the same view always shows the same examples. */
export function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    h ^= h >>> 16
    return (h >>> 0) / 4294967296
  }
}

const REVIEWS: { topic: string; rating: number; text: string; fix: string }[] = [
  { topic: 'Очередь', rating: 2, text: 'Стояла 20 минут, работала одна касса, вторая закрыта.', fix: 'Вторая касса открыта в часы пик с 18 до 21.' },
  { topic: 'Нет товара', rating: 2, text: 'Третий раз прихожу за препаратом, а его всё нет. Сказали ждать неделю.', fix: 'Товар добавлен в автозаказ, привезли за 2 дня, клиенту позвонили.' },
  { topic: 'Грубость', rating: 1, text: 'Фармацевт разговаривала раздражённо, ничего толком не объяснила.', fix: 'Разговор с сотрудником, повторный инструктаж по сервису.' },
  { topic: 'Цена', rating: 3, text: 'Через дорогу то же самое на 400 тенге дешевле.', fix: 'Цена сверена с конкурентом, клиенту предложили аналог.' },
  { topic: 'Консультация', rating: 5, text: 'Очень внимательная девушка, подобрала аналог и всё подробно рассказала.', fix: 'Благодарность передана сотруднику.' },
  { topic: 'Сервис', rating: 5, text: 'Быстро, вежливо, напомнили про акцию на витамины. Спасибо!', fix: 'Ответили благодарностью.' },
  { topic: 'Сроки годности', rating: 2, text: 'Продали сироп, у которого через месяц заканчивается срок.', fix: 'Проверена витрина, клиенту заменили товар.' },
  { topic: 'Доставка', rating: 3, text: 'Заказ на сайте собрали только на следующий день.', fix: 'Сборка интернет-заказов перенесена на утреннюю смену.' },
  { topic: 'Чистота', rating: 3, text: 'У входа грязно, ступеньки скользкие.', fix: 'Добавлена уборка входа дважды в день.' },
  { topic: 'Консультация', rating: 4, text: 'Хорошо подсказали по дозировке для ребёнка.', fix: 'Ответили благодарностью.' },
  { topic: 'Очередь', rating: 2, text: 'Вечером огромная очередь, а сотрудники раскладывают товар.', fix: 'Выкладка перенесена на утро.' },
  { topic: 'Нет товара', rating: 3, text: 'Не было нужной дозировки, предложили только заказ.', fix: 'Дозировка добавлена в матрицу аптеки.' },
  { topic: 'Грубость', rating: 2, text: 'Отказались принять возврат, даже не выслушав.', fix: 'Клиенту перезвонил МАС, возврат оформлен.' },
  { topic: 'Сервис', rating: 5, text: 'Лучшая аптека в районе, всегда всё есть.', fix: 'Ответили благодарностью.' },
]

const SOURCES: ReviewSource[] = ['2gis', '2gis', 'google', 'google', 'instagram', 'site']

function weakestFirst(list: HelperPharmacy[]): HelperPharmacy[] {
  const g = (p: HelperPharmacy) => growth(p.figures.amount, p.figures.amountBefore) ?? 0
  return [...list].sort((a, b) => g(a) - g(b))
}

export function demoReviews(pharmacies: HelperPharmacy[], seed: string): DemoReview[] {
  if (pharmacies.length === 0) return []
  const r = rng(`reviews|${seed}`)
  const ordered = weakestFirst(pharmacies)
  const count = Math.min(18, Math.max(6, Math.round(pharmacies.length / 3)))
  return Array.from({ length: count }, (_, i) => {
    const tpl = REVIEWS[Math.floor(r() * REVIEWS.length)]
    // Complaints lean to the pharmacies that are falling, praise to the rest: the story matches the sales.
    const pool = tpl.rating <= 2 ? ordered.slice(0, Math.max(1, Math.ceil(ordered.length / 4))) : ordered
    const ph = pool[Math.floor(r() * pool.length)]
    const hoursAgo = Math.round(1 + r() * 26 * (i + 1) * 0.6)
    const good = tpl.rating >= 4
    const roll = r()
    const status: ReviewStatus = good ? 'resolved' : i < 3 ? 'new' : roll < 0.35 ? 'in_work' : roll < 0.45 ? 'new' : 'resolved'
    return {
      id: `demo-${i}`,
      source: SOURCES[Math.floor(r() * SOURCES.length)],
      rating: tpl.rating,
      topic: tpl.topic,
      text: tpl.text,
      pharmacy: ph.number,
      city: ph.city,
      manager: ph.manager || ph.director || 'МАС не назначен',
      hoursAgo,
      status,
      resolution: status === 'resolved' ? tpl.fix : '',
      answerHours: status === 'new' ? null : Math.round((1 + r() * 30) * 10) / 10,
    }
  }).sort((a, b) => a.hoursAgo - b.hoursAgo)
}

const NAMES = ['Айгерим', 'Динара', 'Асель', 'Мадина', 'Жанар', 'Алия', 'Сауле', 'Гульмира', 'Айжан', 'Камила', 'Дана', 'Томирис']
const LETTERS = 'АБЖКМНСТ'

const DIALOGS: { lines: DialogLine[]; advice: string }[] = [
  {
    lines: [
      { who: 'client', text: 'Здравствуйте, что-нибудь от горла, побыстрее.' },
      { who: 'pharmacist', text: 'Есть спрей и пастилки. Температура есть?', mark: { ok: true, note: 'Уточнила симптомы' } },
      { who: 'client', text: 'Нет, просто першит.' },
      { who: 'pharmacist', text: 'Тогда спрей, 2 100 тенге.', mark: { ok: false, note: 'Не предложила промо-пастилки' } },
      { who: 'client', text: 'Хорошо, давайте.' },
      { who: 'pharmacist', text: 'Чек нужен? Хорошего дня!', mark: { ok: true, note: 'Вежливое завершение' } },
    ],
    advice: 'Предложить пастилки из промо: «С ними горло пройдёт быстрее, сегодня по акции»',
  },
  {
    lines: [
      { who: 'client', text: 'Мне витамины для ребёнка, 6 лет.' },
      { who: 'pharmacist', text: 'Вот жевательные, дети их любят. Сейчас на них акция.', mark: { ok: true, note: 'Предложила промо-товар' } },
      { who: 'client', text: 'А они не аллергенные?' },
      { who: 'pharmacist', text: 'Без красителей, можно с трёх лет.', mark: { ok: true, note: 'Ответила по существу' } },
      { who: 'pharmacist', text: 'Возьмёте ещё омегу? Вместе усваиваются лучше.', mark: { ok: true, note: 'Допродажа' } },
      { who: 'client', text: 'Давайте обе.' },
    ],
    advice: 'Образцовый разговор: показать на планёрке как пример',
  },
  {
    lines: [
      { who: 'client', text: 'Есть это лекарство? (показывает рецепт)' },
      { who: 'pharmacist', text: 'Нет.', mark: { ok: false, note: 'Не предложила аналог' } },
      { who: 'client', text: 'А когда будет?' },
      { who: 'pharmacist', text: 'Не знаю, спросите завтра.', mark: { ok: false, note: 'Не предложила заказ' } },
    ],
    advice: 'Предложить аналог с тем же действующим веществом или оформить заказ на завтра',
  },
]

export function demoListening(pharmacies: HelperPharmacy[], seed: string): DemoListening {
  const r = rng(`listen|${seed}`)
  const list = pharmacies.slice(0, 12)
  const pick = () => `${NAMES[Math.floor(r() * NAMES.length)]} ${LETTERS[Math.floor(r() * LETTERS.length)]}.`
  const sessions = list.map((p, i) => {
    const g = growth(p.figures.amount, p.figures.amountBefore) ?? 0
    const lift = Math.max(-15, Math.min(15, g))
    return {
      pharmacy: p.number,
      city: p.city,
      pharmacist: pick(),
      live: i === 0 || r() < 0.75,
      promo: Math.round(Math.max(8, Math.min(92, 38 + lift * 2 + r() * 20))),
      upsell: Math.round(Math.max(5, Math.min(80, 24 + lift + r() * 18))),
      polite: Math.round(Math.max(55, Math.min(99, 84 + lift / 2 + r() * 10))),
    }
  })
  const avg = (k: 'promo' | 'upsell' | 'polite') =>
    sessions.length ? Math.round(sessions.reduce((s, x) => s + x[k], 0) / sessions.length) : 0
  const d = DIALOGS[Math.floor(r() * DIALOGS.length)]
  const first = sessions[0]
  return {
    sessions,
    dialog: {
      pharmacy: first?.pharmacy ?? '',
      city: first?.city ?? '',
      pharmacist: first?.pharmacist ?? '',
      lines: d.lines,
      advice: d.advice,
    },
    scores: { promo: avg('promo'), upsell: avg('upsell'), polite: avg('polite') },
    advice: [
      'В 4 из 10 разговоров о простуде не предлагают промо-пастилки: добавить фразу в скрипт',
      'Когда товара нет, аналог предлагают только в 52% случаев: разобрать на планёрке',
      'Вечером после 19:00 вежливость падает на 9 пунктов: проверить нагрузку смены',
    ],
  }
}

export const DIALOG_COUNT = DIALOGS.length
export function dialogAt(i: number): { lines: DialogLine[]; advice: string } {
  return DIALOGS[((i % DIALOGS.length) + DIALOGS.length) % DIALOGS.length]
}

/** Demo service figures of one row of the table: rating in reviews, unanswered complaints, the listening scores.
 *  Steady for the same row and a little better where sales grow, so the example tells one story. */
export function serviceOf(key: string, growthPct: number | null): { rating: number; complaints: number; promo: number; polite: number } {
  const r = rng(`service|${key}`)
  const lift = Math.max(-15, Math.min(15, growthPct ?? 0)) / 15
  return {
    rating: Math.round(Math.max(3.4, Math.min(4.9, 4.3 + lift * 0.35 + (r() - 0.5) * 0.5)) * 10) / 10,
    complaints: Math.max(0, Math.round(1.6 - lift * 1.5 + (r() - 0.4) * 2.5)),
    promo: Math.round(Math.max(18, Math.min(85, 48 + lift * 15 + (r() - 0.5) * 24))),
    polite: Math.round(Math.max(70, Math.min(98, 88 + lift * 5 + (r() - 0.5) * 10))),
  }
}

/** The answer the AI drafts for a review (demo): thanks for praise, an apology and the fix for a complaint. */
export function draftReply(r: Pick<DemoReview, 'rating' | 'topic' | 'pharmacy'>): string {
  if (r.rating >= 4) return 'Спасибо за тёплый отзыв! Передали благодарность нашим фармацевтам. Будем рады видеть вас снова.'
  const fix: Record<string, string> = {
    Очередь: 'В часы пик теперь работают обе кассы.',
    'Нет товара': 'Препарат добавили в постоянный заказ аптеки, он будет в наличии.',
    Грубость: 'Мы поговорили с сотрудником, такого больше не повторится.',
    Цена: 'Мы сверили цены и готовы предложить вам аналог дешевле.',
    'Сроки годности': 'Мы проверили витрину и готовы заменить товар.',
    Доставка: 'Интернет-заказы теперь собирают с утра.',
    Чистота: 'Уборку входа делаем дважды в день.',
  }
  return `Здравствуйте! Извините за неудобство в аптеке № ${r.pharmacy}. ${fix[r.topic] ?? 'Мы уже разбираемся.'} Если удобно, оставьте номер в сообщениях, менеджер вам перезвонит.`
}
