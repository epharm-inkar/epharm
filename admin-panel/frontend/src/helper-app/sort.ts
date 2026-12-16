// Sorting by a column heading, as in every table of the owner's projects: 1st click down, 2nd up, 3rd off.

export type SortState<K extends string> = { key: K; dir: 'asc' | 'desc' } | null

export function nextSort<K extends string>(current: SortState<K>, key: K): SortState<K> {
  if (!current || current.key !== key) return { key, dir: 'desc' }
  return current.dir === 'desc' ? { key, dir: 'asc' } : null
}

export function sortRows<T, K extends string & keyof T>(rows: T[], sort: SortState<K>): T[] {
  if (!sort) return rows
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = a[sort.key]
    const y = b[sort.key]
    if (x == null && y == null) return 0
    if (x == null) return 1
    if (y == null) return -1
    if (typeof x === 'string' && typeof y === 'string') return x.localeCompare(y, 'ru', { numeric: true }) * sign
    return ((x as number) - (y as number)) * sign
  })
}
