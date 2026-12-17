import { describe, expect, it } from 'vitest'
import { nextSmartHeaderState } from './useSmartHeader'

const shown = { hidden: false, floating: false }

describe('phone header on scroll', () => {
  it('always shows near the top of the page', () => {
    expect(nextSmartHeaderState(400, 10, { hidden: true, floating: true })).toEqual({
      hidden: false,
      floating: true,
    })
    expect(nextSmartHeaderState(20, 0, { hidden: false, floating: true })).toEqual(shown)
  })

  it('hides on scroll down and comes back on scroll up', () => {
    const down = nextSmartHeaderState(200, 260, shown)
    expect(down).toEqual({ hidden: true, floating: true })
    expect(nextSmartHeaderState(260, 230, down)).toEqual({ hidden: false, floating: true })
  })

  it('ignores small jitters', () => {
    const state = { hidden: true, floating: true }
    expect(nextSmartHeaderState(300, 304, state)).toBe(state)
    expect(nextSmartHeaderState(300, 296, state)).toBe(state)
  })
})
