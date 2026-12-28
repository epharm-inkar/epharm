// «Показ с примерами»: an administrator shows the cabinet as it will be once everything is connected. The parts without a source
// yet (complaints, reviews, tasks, saved sales, listening, shelves) are filled with made-up data, each marked as such.
// Nothing done to an example reaches the server; people who are not administrators never see one.

import { useSyncExternalStore } from 'react'
import { DEMO } from './demo/on'

const KEY = 'kabinet-show'
const read = () => {
  if (DEMO) return true
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}
let state = { on: read(), version: 0 }
const listeners = new Set<() => void>()
const set = (next: typeof state) => {
  state = next
  listeners.forEach((l) => l())
}

export function setShow(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Without storage the choice lives until the page is closed.
  }
  set({ on, version: state.version + 1 })
}

/** An example was changed: everything counted from the examples is counted again. */
export const touch = () => set({ ...state, version: state.version + 1 })

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useShowState = () => useSyncExternalStore(subscribe, () => state)
