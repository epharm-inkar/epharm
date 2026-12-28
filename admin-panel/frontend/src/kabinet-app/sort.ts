// Sorting by a column heading, as in every table of the owner's projects: 1st click sorts, 2nd reverses, 3rd switches off.

export type Sort = { key: string; dir: 'asc' | 'desc' } | null

export function nextSort(now: Sort, key: string, first: 'asc' | 'desc' = 'desc'): Sort {
  if (!now || now.key !== key) return { key, dir: first }
  return now.dir === first ? { key, dir: first === 'desc' ? 'asc' : 'desc' } : null
}

/** Rows without a value stay at the end in both directions. */
export function sortBy<T>(rows: T[], sort: Sort, value: (row: T, key: string) => number | string | null): T[] {
  if (!sort) return rows
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = value(a, sort.key)
    const y = value(b, sort.key)
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
    if (typeof x === 'string' || typeof y === 'string') return String(x).localeCompare(String(y), 'ru', { numeric: true }) * sign
    return (x - y) * sign
  })
}
