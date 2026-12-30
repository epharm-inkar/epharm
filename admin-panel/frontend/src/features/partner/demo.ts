import type { CourseDto, CourseLessonDto, CourseLessonKind } from '@/lib/api-types'
import type { PartnerCounts, PartnerPlace, PartnerReport, PartnerSource } from './partner-api'

/**
 * The example at /partner/demo, to show the cabinet to a company before its course exists. Everything is made up and
 * computed in the browser: no request is sent. Never put real courses, pharmacies, names or figures here.
 */

const ID = 'example'
const TITLE = 'Пример курса: консультация покупателя в аптеке'
const PEOPLE = 640
const DAYS = 38
const DAY_MS = 24 * 60 * 60 * 1000
const STARTED_SHARE = 0.71
const PASSED_SHARE = 0.78
const CITIES: [name: string, pharmacies: number][] = [
  ['Алматы', 34],
  ['Астана', 27],
  ['Шымкент', 16],
  ['Караганда', 12],
  ['Актобе', 9],
  ['Павлодар', 7],
  ['Костанай', 6],
  ['Тараз', 5],
]

const question = (id: string, prompt: string, options: string[], correctOption: number, explanation: string) => ({
  id,
  prompt,
  options,
  correctOption,
  explanation,
  lessonId: '',
})

function lesson(order: number, kind: CourseLessonKind, title: string, durationMin: number, rest: Partial<CourseLessonDto>): CourseLessonDto {
  return {
    id: `example-${order}`,
    title,
    description: '',
    content: '',
    kind,
    videoUrl: null,
    externalUrl: null,
    liveProvider: null,
    liveStatus: null,
    liveStartAt: null,
    liveEndAt: null,
    liveChatEnabled: false,
    liveQaEnabled: false,
    liveReactionsEnabled: false,
    livePolls: [],
    required: true,
    minimumWatchPct: null,
    quizQuestions: [],
    quizPassingScore: 80,
    attachments: [],
    durationMin,
    order,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...rest,
  }
}

const LESSONS: CourseLessonDto[] = [
  lesson(0, 'text', 'Как начать разговор с покупателем', 4, {
    content:
      'Первые слова задают тон всему разговору.\n\nПоздоровайтесь, посмотрите на покупателя и дайте ему договорить. Один открытый вопрос помогает понять, зачем человек пришёл.\n\nПример: «Подскажите, для кого подбираем?»',
  }),
  lesson(1, 'quiz', 'Проверьте себя: начало разговора', 2, {
    quizQuestions: [
      question('q1', 'С чего лучше начать разговор?', ['С открытого вопроса', 'С названия товара', 'С цены'], 0, 'Открытый вопрос даёт покупателю рассказать, что ему нужно.'),
      question('q2', 'Покупатель ещё говорит. Что делать?', ['Дослушать', 'Предложить товар', 'Позвать следующего'], 0, 'Дослушав до конца, легче понять запрос.'),
    ],
  }),
  lesson(2, 'text', 'Какие вопросы задать', 5, {
    content:
      'Если вопрос о здоровье выходит за рамки консультации, посоветуйте обратиться к врачу.\n\nЧтобы помочь с выбором, уточните три вещи:\n\n1. Для кого покупка.\n2. Что человек уже пробовал.\n3. Что для него важно: форма выпуска, цена, удобство.',
  }),
  lesson(3, 'text', 'Как рассказать о товаре', 4, {
    content:
      'Говорите простыми словами: что это, как пользоваться, на что обратить внимание в инструкции.\n\nПокажите упаковку и дайте её в руки. Предложите два варианта, а не пять: так проще выбрать.',
  }),
  lesson(4, 'test', 'Итоговый тест', 6, {
    quizQuestions: [
      question('f1', 'Сколько вариантов лучше предложить?', ['Два', 'Пять', 'Все, что есть'], 0, ''),
      question('f2', 'Вопрос выходит за рамки консультации. Что посоветовать?', ['Обратиться к врачу', 'Купить самое дорогое', 'Прийти завтра'], 0, ''),
      question('f3', 'Что уточнить в первую очередь?', ['Для кого покупка', 'Способ оплаты', 'Есть ли пакет'], 0, ''),
    ],
  }),
]

const COURSE: CourseDto = {
  id: ID,
  title: TITLE,
  description: 'Короткий курс для фармацевтов: как начать разговор, что спросить и как рассказать о товаре.',
  status: 'published',
  category: '',
  lessons: LESSONS.length,
  durationMin: LESSONS.reduce((sum, item) => sum + item.durationMin, 0),
  enrolled: 0,
  completed: 0,
  bonus: 0,
  lessonItems: LESSONS,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
}

/** The same «random» figures at every opening (mulberry32). */
function figures(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

interface Learner {
  city: string
  pharmacy: string
  /** Days ago; null: not yet. */
  started: number | null
  passed: number | null
  /** Lessons finished, of LESSONS. */
  done: number
  score: number
}

function learners(): Learner[] {
  const next = figures(942)
  const places = CITIES.flatMap(([city, count]) =>
    Array.from({ length: count }, (_, index) => ({ city, pharmacy: `Аптека ${index + 1}, ${city}` })),
  )
  return Array.from({ length: PEOPLE }, (_, index) => {
    const place = places[index % places.length]
    if (next() > STARTED_SHARE) return { ...place, started: null, passed: null, done: 0, score: 0 }
    // Most begin in the first weeks after the course opens.
    const started = Math.floor(DAYS * (1 - next() ** 1.6))
    if (next() > PASSED_SHARE)
      return { ...place, started, passed: null, done: Math.floor(next() * (LESSONS.length - 1)), score: 0 }
    const passed = Math.max(0, started - Math.floor(next() * 4))
    return { ...place, started, passed, done: LESSONS.length, score: 80 + Math.floor(next() * 5) * 5 }
  })
}

const count = (people: Learner[]): PartnerCounts => ({
  assigned: people.length,
  started: people.filter((person) => person.started !== null).length,
  passed: people.filter((person) => person.passed !== null).length,
})

function placesBy(people: Learner[], key: 'city' | 'pharmacy'): PartnerPlace[] {
  const groups = new Map<string, Learner[]>()
  for (const person of people) groups.set(person[key], [...(groups.get(person[key]) ?? []), person])
  return [...groups]
    .map(([name, own]) => ({ name, city: own[0].city, counts: count(own) }))
    .sort((a, b) => b.counts.passed - a.counts.passed || b.counts.assigned - a.counts.assigned)
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

export function demoReport(now: Date = new Date()): PartnerReport {
  const people = learners()
  const passed = people.filter((person) => person.passed !== null)
  const score = Math.round(average(passed.map((person) => person.score)))
  const within = (ago: number | null) => ago !== null && ago < 7
  return {
    programId: ID,
    title: TITLE,
    generatedAt: now.toISOString(),
    counts: count(people),
    passedWeek: people.filter((person) => within(person.passed)).length,
    startedWeek: people.filter((person) => within(person.started)).length,
    certificates: passed.length,
    averageScore: score,
    days: Array.from({ length: DAYS + 1 }, (_, index) => {
      const ago = DAYS - index
      return {
        date: new Date(now.getTime() - ago * DAY_MS).toISOString().slice(0, 10),
        started: people.filter((person) => person.started === ago).length,
        passed: people.filter((person) => person.passed === ago).length,
      }
    }),
    cities: placesBy(people, 'city'),
    pharmacies: placesBy(people, 'pharmacy'),
    lessons: LESSONS.map((item, index) => {
      const finished = people.filter((person) => person.done > index).length
      const graded = item.kind === 'quiz' || item.kind === 'test'
      return {
        id: item.id,
        title: item.title,
        kind: item.kind,
        opened: people.filter((person) => person.started !== null && person.done >= index).length,
        finished,
        averageScore: graded ? (item.kind === 'test' ? score : 92) : null,
        averageAttempts: graded ? (item.kind === 'test' ? 1.4 : 1.1) : null,
      }
    }),
  }
}

export const demoSource: PartnerSource = {
  key: 'example',
  me: async () => ({ company: 'Ваша компания', courses: [{ programId: ID, title: TITLE }] }),
  report: async () => demoReport(),
  content: async () => COURSE,
}
