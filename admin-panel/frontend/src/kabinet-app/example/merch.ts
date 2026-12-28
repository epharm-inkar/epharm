// Made-up checks of the shelves by photo: what should stand there, what is missing.

import type { Place } from '../api'
import { chance, HOUR, iso, MODEL, staffOf, START, upTo } from './base'

export interface Shelf extends Place {
  id: string
  shelf: string
  state: 'fix' | 'ok' | 'wait'
  missing: string[]
  /** How much of the plan of the shelf is met, percent. */
  score: number
  by: string
  at: string
}
const SHELVES: [string, string[]][] = [
  ['От простуды', ['Саше от простуды', 'Спрей для горла', 'Капли в нос', 'Леденцы', 'Сироп от кашля', 'Противовирусное', 'Салфетки', 'Термометр']],
  ['Витамины', ['Витамин C', 'Витамин D3', 'Магний B6', 'Мультивитамины', 'Омега-3', 'Цинк', 'Железо', 'Кальций']],
  ['Детская', ['Пробиотик детский', 'Капли в нос', 'Крем под подгузник', 'Смесь', 'Салфетки', 'Сироп', 'Термометр', 'Соска']],
  ['Новогодняя витрина', ['Набор витаминов', 'Крем для рук', 'Маски', 'Чай', 'Бальзам для губ', 'Соль для ванн', 'Гематоген', 'Открытка']],
]
export const SLOTS = 8

export function shelvesIn(places: Place[]): Shelf[] {
  return places.filter((p) => p.manager).map((p) => {
    const s = p.profileId * 29
    const [shelf, goods] = SHELVES[upTo(SHELVES.length, s)]
    const luck = p.profileId === MODEL ? 0.7 : chance(s + 1)
    const wait = luck > 0.9
    const holes = wait || luck < 0.55 ? 0 : 1 + upTo(3, s + 2)
    const first = upTo(SLOTS, s + 3)
    const missing = Array.from({ length: holes }, (_, i) => goods[(first + i * 3) % SLOTS])
    return {
      ...p, id: `example-m-${p.profileId}`, shelf, state: wait ? 'wait' as const : holes ? 'fix' as const : 'ok' as const, missing,
      score: wait ? 0 : Math.round(((SLOTS - holes) / SLOTS) * 100), by: staffOf(p.profileId), at: iso(START - (2 + upTo(70, s + 4)) * HOUR),
    }
  })
}

const COLORS = ['#0b6b4c', '#7fb59f', '#d9a441', '#3d7ea6', '#c96a4a', '#88a93f', '#5b6fa8', '#b9c9c2']
/** A drawing in place of a photo: two boards with boxes, a dashed hole where a product is missing. */
export function shelfPicture(shelf: string, missing: string[]): string {
  const goods = SHELVES.find(([name]) => name === shelf)?.[1] ?? SHELVES[0][1]
  const seed = shelf.length
  const box = goods.map((name, i) => {
    const x = 14 + (i % 4) * 74
    const floor = i < 4 ? 88 : 178
    const h = 44 + upTo(18, seed + i)
    if (missing.includes(name)) return `<rect x='${x}' y='${floor - 58}' width='58' height='56' rx='5' fill='#fbeae4' stroke='#b3300f' stroke-width='2' stroke-dasharray='6 5'/>`
    const c = COLORS[(i + seed) % COLORS.length]
    return [0, 1].map((k) => `<rect x='${x + k * 30}' y='${floor - h}' width='27' height='${h}' rx='3' fill='${c}'/><rect x='${x + k * 30 + 4}' y='${floor - h + 10}' width='19' height='${Math.round(h * 0.34)}' rx='2' fill='#fff' opacity='.85'/>`).join('')
  }).join('')
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 314 196'><rect width='314' height='196' fill='#eef3f0'/>${box}<rect y='88' width='314' height='7' fill='#a9bdb5'/><rect y='178' width='314' height='7' fill='#a9bdb5'/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
