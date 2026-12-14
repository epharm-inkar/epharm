// Squarified treemap (Bruls, Huizing, van Wijk): tiles keep close to squares, so small pharmacies stay readable.
// Pure: rectangles in a 0..width × 0..height box, in the order of the input sorted by value.

export interface TreemapItem<T> {
  value: number
  data: T
}
export interface TreemapTile<T> {
  x: number
  y: number
  w: number
  h: number
  data: T
}

function worst(row: number[], side: number): number {
  const sum = row.reduce((a, b) => a + b, 0)
  const max = Math.max(...row)
  const min = Math.min(...row)
  const s2 = side * side
  const sum2 = sum * sum
  return Math.max((s2 * max) / sum2, sum2 / (s2 * min))
}

export function squarify<T>(items: TreemapItem<T>[], width: number, height: number): TreemapTile<T>[] {
  const list = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value)
  const total = list.reduce((a, i) => a + i.value, 0)
  if (!total || width <= 0 || height <= 0) return []
  const scale = (width * height) / total
  const areas = list.map((i) => i.value * scale)
  const out: TreemapTile<T>[] = []
  let x = 0
  let y = 0
  let w = width
  let h = height
  let i = 0
  while (i < areas.length) {
    const side = Math.min(w, h)
    const row = [areas[i]]
    let j = i + 1
    while (j < areas.length && worst([...row, areas[j]], side) <= worst(row, side)) {
      row.push(areas[j])
      j += 1
    }
    const sum = row.reduce((a, b) => a + b, 0)
    if (w >= h) {
      // A column on the left.
      const cw = sum / h
      let cy = y
      row.forEach((a, k) => {
        const ch = a / cw
        out.push({ x, y: cy, w: cw, h: ch, data: list[i + k].data })
        cy += ch
      })
      x += cw
      w -= cw
    } else {
      // A row on the top.
      const rh = sum / w
      let cx = x
      row.forEach((a, k) => {
        const cw = a / rh
        out.push({ x: cx, y, w: cw, h: rh, data: list[i + k].data })
        cx += cw
      })
      y += rh
      h -= rh
    }
    i = j
  }
  return out
}
