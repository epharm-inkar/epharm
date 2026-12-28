// Answers of the server for the demonstration, all made up: 60 pharmacies, their people, sales, products and courses.

import { AxiosError, AxiosHeaders, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import type { Audience, Course, Executor, Learner, Losses, Me, Overview, People, Pharmacist, Pharmacists, Pharmacy, ProductReport, ProductRow, Role, View } from '../api'
import { chance, HOUR, iso, START, upTo } from '../example/base'
import { addDays, today } from '../format'
import { inside } from '../groups'

const HEADS = ['Марина Лебедева', 'Тимур Аскаров', 'Ольга Сергеева', 'Данияр Мусин']
const MANAGERS = ['Белова А. С.', 'Нуртаева Г. К.', 'Орлов П. И.', 'Садыкова Л. М.', 'Крылова Е. В.', 'Абишев Р. Т.', 'Зимина Н. О.', 'Каримова Д. А.', 'Фомин С. Л.', 'Ержанова М. Б.', 'Громова И. П.', 'Тлеуов А. Н.']
const PEOPLE = ['Асель Нурланова', 'Мария Ким', 'Динара Сапарова', 'Ольга Титова', 'Гульмира Ахметова', 'Ерлан Байжанов', 'Наталья Попова', 'Жанар Омарова', 'Тимур Рахимов', 'Ирина Власова']
const CITIES = ['Астана', 'Алматы', 'Шымкент', 'Караганда']
const STREETS = ['ул. Садовая', 'пр. Центральный', 'ул. Школьная', 'ул. Парковая', 'ул. Речная', 'пр. Молодёжный']
const GOODS: [string, string, number][] = [
  ['Противовирусное 75 мг капс. №10', 'от простуды', 5_300], ['Магний с B6 таб. №60', 'витамины', 6_900], ['Порошок от гриппа №10, лимон', 'от простуды', 4_100], ['Пробиотик капс. №30', 'для желудка', 5_800],
  ['Обезболивающее капс. 200 мг №20', 'обезболивающие', 2_400], ['Спрей для горла 30 мл', 'от простуды', 3_600], ['Витамин D3 капли 10 мл', 'витамины', 3_900], ['Тонометр автоматический', 'приборы', 18_900],
  ['Капли в нос детские 10 мл', 'детям', 1_850], ['Крем детский 100 мл', 'детям', 2_200], ['Омега-3 капс. №60', 'витамины', 7_400], ['Физраствор 200 мл', 'растворы', 390],
]
const COURSES: [string, string, number, number | null][] = [['d1', 'Как предлагать замену', 0.64, 9], ['d2', 'Витамины зимой: 5 вопросов покупателю', 0.38, 16], ['d3', 'Пожарная безопасность', 0.86, null]]
const TO = addDays(today(), -1)
const FROM = addDays(TO, -6)

const PHARMACIES: Pharmacy[] = Array.from({ length: 60 }, (_, i) => {
  const id = i + 1
  const m = Math.floor(i / 5)
  const division = Math.floor(m / 3) + 1
  const amount = Math.round(900_000 + chance(id * 3) * 2_900_000)
  const before = Math.round(amount * (0.8 + chance(id * 5) * 0.22) * (id % 13 === 0 ? 1.45 : 1))
  const receipts = Math.round(amount / (3_100 + upTo(1_500, id)))
  const month = 2 + upTo(11, id * 7)
  return {
    profileId: id, city: CITIES[division - 1], address: `${STREETS[id % STREETS.length]}, ${1 + upTo(90, id * 11)}`, division, director: HEADS[division - 1], manager: MANAGERS[m], category: 'A',
    figures: { amount, amountBefore: before, receipts, receiptsBefore: Math.round((receipts * before) / amount), promoAmount: 0, promoAmountBefore: 0 },
    rating: { firmId: '', rating: Math.round((3.2 + chance(id * 13) * 1.7) * 10) / 10, ratingsCount: 40 + upTo(260, id * 17), reviewsYear: month * 9, negativeYear: Math.round(month * 9 * (0.15 + chance(id * 19) * 0.4)), reviewsMonth: month, negativeMonth: Math.round(month * (0.15 + chance(id * 19) * 0.4)) },
    coursePeople: 3, coursePassed: 0, openComplaints: 0, openTasks: 0, lateTasks: 0, stopped: 0, lost: 0,
  }
})

const passed = (person: number, course: number) => chance(person * 41 + course * 97) < COURSES[course][2]
const STAFF: Pharmacist[] = PHARMACIES.flatMap((p) => Array.from({ length: 3 }, (_, k): Pharmacist => {
  const n = p.profileId * 10 + k
  const part = [0.42, 0.34, 0.24][k]
  return {
    profileId: p.profileId, city: p.city, address: p.address, division: p.division, director: p.director, manager: p.manager,
    id: `demo-${n}`, name: PEOPLE[(p.profileId * 3 + k * 7) % PEOPLE.length],
    receipts: Math.round(p.figures.receipts * part), receiptsBefore: Math.round(p.figures.receiptsBefore * part), amount: Math.round(p.figures.amount * part), amountBefore: Math.round(p.figures.amountBefore * part),
    promoPacks: upTo(34, n), courses: COURSES.length, coursesPassed: COURSES.filter((_, c) => passed(n, c)).length, openTasks: chance(n) > 0.8 ? 1 : 0, lateTasks: 0, rescued: 0, rescuedAmount: 0,
  }
}))

/** What a product does in a pharmacy: most sell, the rest stopped or never sold. */
function rowOf(p: Pharmacy, g: number): ProductRow {
  const s = p.profileId * 61 + g * 211
  const luck = chance(s)
  const edge = 0.26 / (1 + g * 0.18)
  const state = luck < edge ? 'stopped' : luck < edge + 0.05 ? 'missing' : luck > 0.93 ? 'rare' : 'sells'
  const usual = state === 'missing' ? 0 : Math.round(GOODS[g][2] * (1.4 + chance(s + 1) * 3))
  return {
    profileId: p.profileId, city: p.city, address: p.address, division: p.division, manager: p.manager, state,
    stock: state === 'missing' || (state === 'stopped' && chance(s + 2) < 0.7) ? 0 : 1 + upTo(9, s + 3), lastSale: state === 'missing' ? null : addDays(TO, state === 'stopped' ? -8 - upTo(5, s + 4) : -upTo(3, s + 4)),
    week: state === 'sells' ? Math.round(usual * (0.8 + chance(s + 5) * 0.5)) : 0, usual, lost: state === 'stopped' ? usual : state === 'missing' ? GOODS[g][2] * 2 : 0,
  }
}
const sum = <T,>(list: T[], pick: (x: T) => number) => list.reduce((a, x) => a + pick(x), 0)
for (const p of PHARMACIES) {
  const stopped = GOODS.map((_, g) => rowOf(p, g)).filter((r) => r.state === 'stopped')
  p.stopped = stopped.length
  p.lost = sum(stopped, (r) => r.lost)
  p.coursePassed = STAFF.filter((x) => x.profileId === p.profileId && passed(Number(x.id.slice(5)), 0)).length
}

function losses(list: Pharmacy[]): Losses {
  const of = (state: 'stopped' | 'missing') => GOODS.map(([name, manufacturer], g) => {
    const rows = list.map((p) => rowOf(p, g)).filter((r) => r.state === state)
    return { productId: g + 1, name, manufacturer, pharmacies: rows.length, of: list.length, lost: sum(rows, (r) => r.lost), empty: rows.filter((r) => !r.stock).length, dry: sum(rows, (r) => (r.stock ? 0 : r.lost)) }
  }).filter((x) => x.pharmacies).sort((a, b) => b.lost - a.lost)
  const stopped = of('stopped')
  const missing = of('missing')
  return {
    from: addDays(TO, -27), to: TO, weekFrom: FROM, coreProducts: 380, assessed: list.length, stockReadAt: iso(START - 3 * HOUR),
    stoppedLost: sum(stopped, (x) => x.lost), stoppedLostEmpty: sum(stopped, (x) => x.dry), missingLost: sum(missing, (x) => x.lost), stopped, missing,
    pharmacies: list.map((p) => {
      const rows = GOODS.map((_, g) => rowOf(p, g)).filter((r) => r.state === 'missing')
      return { profileId: p.profileId, stopped: p.stopped, stoppedLost: p.lost, missing: rows.length, missingLost: sum(rows, (r) => r.lost) }
    }),
  }
}

const inList = (list: Pharmacy[]) => { const ids = new Set(list.map((p) => p.profileId)); return STAFF.filter((x) => ids.has(x.profileId)) }
const courses = (list: Pharmacy[]): Course[] => COURSES.map(([id, name, , left], c) => {
  const staff = inList(list)
  return { id, name, people: staff.length, passed: staff.filter((x) => passed(Number(x.id.slice(5)), c)).length, started: Math.round(staff.length * 0.06), dueOn: left === null ? null : addDays(today(), left) }
})

function overview(view: View, list: Pharmacy[]): Overview {
  const lost = losses(list)
  const totals = { amount: sum(list, (p) => p.figures.amount), amountBefore: sum(list, (p) => p.figures.amountBefore), receipts: sum(list, (p) => p.figures.receipts), receiptsBefore: sum(list, (p) => p.figures.receiptsBefore), promoAmount: 0, promoAmountBefore: 0 }
  const parts = [1.02, 0.97, 1.0, 1.04, 1.13, 0.98, 0.86]
  return {
    scope: { role: view.role, id: view.id, title: view.role === 'director' ? 'Вся сеть' : view.role === 'division' ? `Дивизион ${view.id}` : view.role === 'manager' ? (view.id ?? '') : `Аптека № ${view.id}`, subtitle: '', pharmacies: list.length },
    from: FROM, to: TO, previousFrom: addDays(FROM, -7), previousTo: addDays(FROM, -1), complete: true, totals,
    daily: parts.map((k, i) => ({ day: addDays(FROM, i), amount: Math.round((totals.amount / 7) * k), receipts: Math.round((totals.receipts / 7) * k), amountBefore: Math.round((totals.amountBefore / 7) * (0.95 + chance(i + 40) * 0.1)) })),
    pharmacies: list, courses: courses(list), stoppedProducts: lost.stopped.length, lost: lost.stoppedLost, openComplaints: 0, todo: [], ratingsAt: iso(START - 9 * HOUR),
  }
}

function product(id: number, list: Pharmacy[]): ProductReport | null {
  const good = GOODS[id - 1]
  if (!good) return null
  const rows = list.map((p) => rowOf(p, id - 1)).sort((a, b) => b.lost - a.lost)
  const week = sum(rows, (r) => r.week)
  return {
    productId: id, name: good[0], manufacturer: good[1], core: true, weekFrom: FROM, to: TO, stockReadAt: iso(START - 3 * HOUR), lost: sum(rows, (r) => r.lost), pharmacies: rows,
    weeks: [1.2, 1.25, 1.31, 1.28, 1.36, 1.3, 1.16, 1].map((k, i) => ({ from: addDays(FROM, (i - 7) * 7), to: addDays(TO, (i - 7) * 7), amount: Math.round(week * k) })),
  }
}

function learners(id: string, list: Pharmacy[]): { course: Course; people: Learner[] } | null {
  const c = COURSES.findIndex((x) => x[0] === id)
  if (c < 0) return null
  return {
    course: courses(list)[c],
    people: inList(list).map((x) => {
      const n = Number(x.id.slice(5))
      const state = passed(n, c) ? 'passed' : chance(n + 7) > 0.85 ? 'started' : 'none'
      return { name: x.name, profileId: x.profileId, city: x.city, address: x.address, manager: x.manager, state, progress: state === 'passed' ? 100 : state === 'started' ? 40 : 0, passedOn: state === 'passed' ? addDays(TO, -upTo(26, n + c)) : null }
    }),
  }
}

const ME: Me = { admin: true, name: 'Демо', role: 'director', scopeId: null, delivery: false, peopleSignIn: false, reviews: { connected: false, syncedAt: null, error: null, ratingsAt: null }, bridge: true }
const people = (): People => ({
  divisions: HEADS.map((director, i) => ({ number: i + 1, director, pharmacies: 15 })),
  managers: MANAGERS.map((name, i) => ({ name, divisions: [Math.floor(i / 3) + 1], pharmacies: 5 })),
  pharmacies: PHARMACIES.map(({ profileId, city, address, division, director, manager }) => ({ profileId, city, address, division, director, manager })),
})

function preview(list: Pharmacy[], body: { executor: Executor; audience: Audience }) {
  const a = body.audience
  const all = ![a.divisions, a.managers, a.cities, a.pharmacies, a.pharmacists].some((x) => x?.length)
  const chosen = new Set(a.pharmacists ?? [])
  const at = list.filter((p) => all || a.divisions.includes(p.division ?? 0) || a.managers.includes(p.manager) || a.cities.includes(p.city) || a.pharmacies.includes(p.profileId) || STAFF.some((x) => x.profileId === p.profileId && chosen.has(x.id)))
  const names = body.executor === 'pharmacy' ? at.map((p) => `№ ${p.profileId}, ${p.city}, ${p.address}`)
    : body.executor === 'pharmacist' ? inList(at).filter((x) => !chosen.size || chosen.has(x.id)).map((x) => `${x.name}, № ${x.profileId}`)
      : [...new Set(at.map((p) => (body.executor === 'manager' ? p.manager : p.director)))]
  return { receivers: names.length, pharmacies: at.length, names: names.slice(0, 6) }
}

/** The answer to one request; undefined: there is no such page in the demonstration. */
export function reply(path: string, params: Record<string, unknown> = {}, body?: unknown): unknown {
  const view: View = { role: (params.role as Role | undefined) ?? 'director', id: params.id == null ? null : String(params.id) }
  const list = PHARMACIES.filter(inside(view))
  const [section, id, more] = path.replace(/^\/api\/kabinet\/?/, '').split('/')
  if (more) return undefined
  if (section === 'tasks' && id === 'preview') return preview(list, body as { executor: Executor; audience: Audience })
  if (section === 'products' && id) return product(Number(id), list) ?? undefined
  if (section === 'courses') return id ? (learners(id, list) ?? undefined) : courses(list)
  if (id) return undefined
  switch (section) {
    case 'me': return ME
    case 'people': return people()
    case 'overview': return overview(view, list)
    case 'losses': return losses(list)
    case 'pharmacists': return { from: FROM, to: TO, people: inList(list) } satisfies Pharmacists
    default: return undefined
  }
}

/** In place of the network: axios asks here and never sends anything. */
export async function demoAdapter(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
  const body: unknown = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : config.data
  const data = reply(config.url ?? '', config.params as Record<string, unknown> | undefined, body)
  const response = (status: number, said: unknown): AxiosResponse => ({ data: said, status, statusText: '', headers: new AxiosHeaders(), config })
  if (data === undefined) throw new AxiosError('Not in the demonstration', AxiosError.ERR_BAD_REQUEST, config, null, response(404, { message: 'В демонстрации этого нет.' }))
  // The answer is a copy, as it is over the network: the page may not change the made-up data.
  return response(200, structuredClone(data))
}
