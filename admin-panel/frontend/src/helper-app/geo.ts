// Cities of Kazakhstan on the studio map: coordinates of the towns where the network has pharmacies.
// Names from Standard-N vary («г. Алматы», «Нур-Султан», «Өскемен»), so they are matched loosely.

import { KZ_HEIGHT, KZ_WIDTH } from './kz-outline'

const COS = Math.cos((48 * Math.PI) / 180)

/** The same projection as kz-outline.ts. */
export function project(lat: number, lon: number): { x: number; y: number } {
  return { x: (lon - 46) * COS * 20, y: (56 - lat) * 20 }
}

const CITIES: Record<string, [number, number]> = {
  алматы: [43.24, 76.89],
  астана: [51.17, 71.43],
  шымкент: [42.32, 69.59],
  караганда: [49.8, 73.1],
  актобе: [50.28, 57.17],
  тараз: [42.9, 71.37],
  павлодар: [52.29, 76.97],
  'усть-каменогорск': [49.95, 82.61],
  семей: [50.41, 80.25],
  атырау: [47.09, 51.92],
  костанай: [53.21, 63.62],
  кызылорда: [44.85, 65.51],
  уральск: [51.23, 51.37],
  петропавловск: [54.87, 69.14],
  актау: [43.65, 51.17],
  темиртау: [50.05, 72.96],
  туркестан: [43.3, 68.27],
  кокшетау: [53.28, 69.39],
  талдыкорган: [45.02, 78.37],
  экибастуз: [51.73, 75.32],
  рудный: [52.97, 63.12],
  жезказган: [47.78, 67.71],
  балхаш: [46.85, 74.98],
  конаев: [43.87, 77.07],
  сатпаев: [47.9, 67.53],
  кентау: [43.52, 68.51],
  жанаозен: [43.34, 52.86],
  аксай: [51.17, 52.99],
  каскелен: [43.2, 76.62],
  талгар: [43.3, 77.24],
  есик: [43.36, 77.45],
  щучинск: [52.94, 70.2],
  степногорск: [52.35, 71.88],
  аксу: [52.04, 76.93],
  лисаковск: [52.54, 62.49],
  риддер: [50.34, 83.51],
  жаркент: [44.16, 80.0],
  сарыагаш: [41.45, 69.17],
  косшы: [51.0, 71.3],
  хромтау: [50.25, 58.44],
  кульсары: [46.95, 54.01],
  байконыр: [45.62, 63.31],
  аральск: [46.8, 61.67],
  зайсан: [47.47, 84.87],
  шахтинск: [49.71, 72.59],
  сарань: [49.79, 72.85],
  абай: [49.63, 72.86],
  кандыагаш: [49.47, 57.42],
  шу: [43.6, 73.76],
  житикара: [52.19, 61.2],
  аркалык: [50.25, 66.92],
  приозерск: [46.05, 73.7],
  каратау: [43.18, 70.46],
  ленгер: [42.18, 69.88],
  сарканд: [45.41, 79.92],
  ушарал: [46.17, 80.94],
  атбасар: [51.81, 68.36],
  макинск: [52.63, 70.42],
  ерейментау: [51.63, 73.1],
  курчатов: [50.76, 78.54],
  алтай: [50.25, 83.35],
  шемонаиха: [50.63, 81.91],
  булаево: [54.9, 70.44],
  тайынша: [53.85, 69.76],
  мамлютка: [54.94, 68.54],
}

const ALIASES: Record<string, string> = {
  'нур-султан': 'астана',
  нурсултан: 'астана',
  целиноград: 'астана',
  өскемен: 'усть-каменогорск',
  оскемен: 'усть-каменогорск',
  'усть каменогорск': 'усть-каменогорск',
  семипалатинск: 'семей',
  капшагай: 'конаев',
  қонаев: 'конаев',
  орал: 'уральск',
  қарағанды: 'караганда',
  шымкент: 'шымкент',
  ақтөбе: 'актобе',
  қостанай: 'костанай',
  қызылорда: 'кызылорда',
  байконур: 'байконыр',
  'алтай (зыряновск)': 'алтай',
  зыряновск: 'алтай',
  'петропавл': 'петропавловск',
}

export function normalizeCity(name: string): string {
  return name
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/^(г\.|город|гор\.|п\.|пос\.|с\.)\s*/u, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Where a city sits on the map, or null when the town is not in the list. */
export function cityPoint(name: string): { x: number; y: number } | null {
  const key = normalizeCity(name)
  const known = CITIES[key] ?? CITIES[ALIASES[key] ?? '']
  return known ? project(known[0], known[1]) : null
}

export interface MapCity {
  name: string
  x: number
  y: number
  amount: number
  growth: number | null
  pharmacies: number
}

export function frame(cities: MapCity[]): { x: number; y: number; w: number; h: number } {
  const pad = 26
  if (cities.length === 0) return { x: -pad, y: -pad, w: KZ_WIDTH + pad * 2, h: KZ_HEIGHT + pad * 2 }
  const xs = cities.map((c) => c.x)
  const ys = cities.map((c) => c.y)
  let x0 = Math.min(...xs) - pad * 2
  let x1 = Math.max(...xs) + pad * 2
  let y0 = Math.min(...ys) - pad * 1.5
  const y1 = Math.max(...ys) + pad * 1.5
  // Never zoom closer than a region, and keep the map's proportions.
  const ratio = (KZ_WIDTH + pad * 2) / (KZ_HEIGHT + pad * 2)
  const minW = 170
  if (x1 - x0 < minW) {
    const cx = (x0 + x1) / 2
    x0 = cx - minW / 2
    x1 = cx + minW / 2
  }
  let w = x1 - x0
  let h = y1 - y0
  if (w / h > ratio) {
    const cy = (y0 + y1) / 2
    h = w / ratio
    y0 = cy - h / 2
  } else {
    const cx = (x0 + x1) / 2
    w = h * ratio
    x0 = cx - w / 2
  }
  if (w >= KZ_WIDTH) return { x: -pad, y: -pad, w: KZ_WIDTH + pad * 2, h: KZ_HEIGHT + pad * 2 }
  return { x: x0, y: y0, w, h }
}
