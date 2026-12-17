import { useEffect, useState } from 'react'

/** Scroll distance in px before the header reacts, so small jitters do not toggle it. */
const SCROLL_STEP = 8
/** Near the top the header always shows. */
const TOP_ZONE = 64

export type SmartHeaderState = { hidden: boolean; floating: boolean }

/** Next header state from the previous and the current scroll position (pure, for tests). */
export function nextSmartHeaderState(
  previousY: number,
  currentY: number,
  state: SmartHeaderState,
): SmartHeaderState {
  if (currentY <= TOP_ZONE) return { hidden: false, floating: currentY > 0 }
  const delta = currentY - previousY
  if (Math.abs(delta) < SCROLL_STEP) return state
  return { hidden: delta > 0, floating: true }
}

/**
 * The phone header of the cabinet hides while the page scrolls down and comes back on the first scroll up
 * (owner's UI rule, 17.12.2026). The CSS applies it below 1024 px only, the desktop header stays in place.
 */
export function useSmartHeader(): SmartHeaderState {
  const [state, setState] = useState<SmartHeaderState>({ hidden: false, floating: false })
  useEffect(() => {
    let lastY = window.scrollY
    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const currentY = window.scrollY
        setState((current) => {
          const next = nextSmartHeaderState(lastY, currentY, current)
          return next.hidden === current.hidden && next.floating === current.floating
            ? current
            : next
        })
        if (Math.abs(currentY - lastY) >= SCROLL_STEP || currentY <= TOP_ZONE) lastY = currentY
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])
  return state
}
