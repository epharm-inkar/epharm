import { describe, expect, it } from 'vitest'
import { ariaSort, cycleSort } from './tableSort'

describe('cycleSort', () => {
  it('goes down, up, then off on three clicks of one column', () => {
    const one = cycleSort<'a' | 'b'>(null, 'a')
    expect(one).toEqual({ by: 'a', dir: 'desc' })
    const two = cycleSort(one, 'a')
    expect(two).toEqual({ by: 'a', dir: 'asc' })
    expect(cycleSort(two, 'a')).toBeNull()
  })

  it('starts a column from its own first order', () => {
    expect(cycleSort(null, 'name', 'asc')).toEqual({ by: 'name', dir: 'asc' })
    expect(cycleSort({ by: 'name', dir: 'asc' }, 'name', 'asc')).toEqual({ by: 'name', dir: 'desc' })
    expect(cycleSort({ by: 'name', dir: 'desc' }, 'name', 'asc')).toBeNull()
  })

  it('another column starts over from its first order', () => {
    expect(cycleSort<'a' | 'b'>({ by: 'a', dir: 'asc' }, 'b')).toEqual({ by: 'b', dir: 'desc' })
  })
})

describe('ariaSort', () => {
  it('names the order of the sorted column only', () => {
    expect(ariaSort({ by: 'a', dir: 'desc' }, 'a')).toBe('descending')
    expect(ariaSort({ by: 'a', dir: 'asc' }, 'a')).toBe('ascending')
    expect(ariaSort<'a' | 'b'>({ by: 'a', dir: 'asc' }, 'b')).toBe('none')
    expect(ariaSort(null, 'a')).toBe('none')
  })
})
