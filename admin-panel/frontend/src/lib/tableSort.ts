// Sorting by a column heading, the same in every table of the admin (Grigoriy, 04.12.2026: «третьим нажатием отключить
// и сделать, как было… во всех таблицах»): the first click sorts, the second turns the order around, the third switches
// sorting off and the table stands in its own order again.

export type SortDir = 'asc' | 'desc'

export interface ColumnSort<K extends string> {
  by: K
  dir: SortDir
}

const opposite = (dir: SortDir): SortDir => (dir === 'desc' ? 'asc' : 'desc')

/**
 * The next state after a click on column `by`. `first` is the order a column starts with: figures from the largest,
 * names from «А». `null` means no sorting: the table keeps its own order.
 */
export function cycleSort<K extends string>(
  current: ColumnSort<K> | null,
  by: K,
  first: SortDir = 'desc',
): ColumnSort<K> | null {
  if (!current || current.by !== by) return { by, dir: first }
  if (current.dir === first) return { by, dir: opposite(first) }
  return null
}

/** The value for `aria-sort` of a column heading. */
export function ariaSort<K extends string>(current: ColumnSort<K> | null, by: K): 'ascending' | 'descending' | 'none' {
  if (!current || current.by !== by) return 'none'
  return current.dir === 'desc' ? 'descending' : 'ascending'
}
