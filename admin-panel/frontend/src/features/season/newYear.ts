// The New Year look of ePharm (INK-681, owner 22.12.2026: «сделать новогоднюю тему… суперкрасиво»). It comes and goes by
// itself: from 15 December to 10 January (Almaty), the same dates every year, no release needed to take it down.
import { useSyncExternalStore } from 'react'

const ALMATY_OFFSET_MS = 5 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const SNOW_KEY = 'epharm.season.snowOff'

export interface NewYearSeason {
  /** The year being greeted: 2027 both on 22 December 2026 and on 5 January 2027. */
  year: number
  /** Whole Almaty days left until 1 January; 0 once it has come. */
  daysLeft: number
}

/** The season on [now], or null outside of it. */
export function newYearSeason(now: Date = new Date()): NewYearSeason | null {
  const local = new Date(now.getTime() + ALMATY_OFFSET_MS)
  const month = local.getUTCMonth()
  const day = local.getUTCDate()
  const year = local.getUTCFullYear()
  if (month === 0 && day <= 10) return { year, daysLeft: 0 }
  if (month !== 11 || day < 15) return null
  const today = Date.UTC(year, 11, day)
  return { year: year + 1, daysLeft: Math.round((Date.UTC(year + 1, 0, 1) - today) / DAY_MS) }
}

const listeners = new Set<() => void>()
let memoryOff = false

function snowOff() {
  try {
    return localStorage.getItem(SNOW_KEY) === '1'
  } catch {
    return memoryOff
  }
}

export function setSnow(on: boolean) {
  memoryOff = !on
  try {
    if (on) localStorage.removeItem(SNOW_KEY)
    else localStorage.setItem(SNOW_KEY, '1')
  } catch {
    // A blocked storage keeps the choice for this page only.
  }
  listeners.forEach((listener) => listener())
}

/** Falling snow is on unless the person switched it off on this device. */
export function useSnow() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => !snowOff(),
    () => false,
  )
}
