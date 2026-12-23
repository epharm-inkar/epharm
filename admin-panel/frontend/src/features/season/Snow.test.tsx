import { afterEach, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { Snow } from './Snow'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** Runs the frames by hand: how long the snow keeps asking for the next one. */
function secondsOfSnow(computer: boolean) {
  const context = new Proxy({}, { get: () => () => undefined, set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
  vi.spyOn(performance, 'now').mockReturnValue(0)
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && computer,
  }))
  let next: FrameRequestCallback | null = null
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    next = callback
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  const view = render(<Snow color="#fff" />)
  let second = 0
  while (next && second < 60) {
    second += 1
    const frame: FrameRequestCallback = next
    next = null
    frame(second * 1000)
  }
  view.unmount()
  return second
}

it('rests after a while on a computer and keeps falling on a phone', () => {
  expect(secondsOfSnow(true)).toBe(13)
  expect(secondsOfSnow(false)).toBe(60)
})
