// What every made-up list is drawn from. The same pharmacy always gets the same story, so the pages agree with one another.

export const HOUR = 3_600_000
export const DAY = 24 * HOUR
/** One moment for the whole visit: an example does not grow older while it is being looked at. */
export const START = Date.now()

export const chance = (n: number) => {
  const x = Math.sin(n * 12.9898) * 43_758.5453
  return x - Math.floor(x)
}
export const pick = <T,>(list: readonly T[], n: number): T => list[Math.floor(chance(n) * list.length)]
export const upTo = (n: number, seed: number) => Math.floor(chance(seed) * n)
export const iso = (at: number) => new Date(at).toISOString()

/** Invented people: nobody real may be blamed in an example. */
const STAFF = ['Асель Н.', 'Мария К.', 'Динара С.', 'Ольга Т.', 'Гульнара А.', 'Ерлан Б.', 'Наталья П.', 'Айгерим Ж.', 'Сауле М.', 'Ирина В.', 'Жанар О.', 'Тимур Р.']
export const staffOf = (profileId: number, k = 0) => STAFF[(profileId + k * 5) % STAFF.length]
export const CUSTOMERS = ['Айгуль', 'Светлана', 'Марат', 'Елена К.', 'Нурлан', 'Дина', 'Олег В.', 'Камила', 'Татьяна', 'Ержан', 'Алия Б.', 'Виктор', 'Жанна', 'Самал', 'Игорь П.', 'Мадина'] as const

/** The pharmacy the show is told about: it always has a complaint and a shelf to fix. */
export const MODEL = 81
export const isExample = (id: string) => id.startsWith('example-')
