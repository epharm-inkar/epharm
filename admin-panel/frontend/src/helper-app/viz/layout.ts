// Where every node of the constellation sits. Pure, tested in studio.test.ts.

export interface Star {
  id: string
  /** Short mark drawn inside the node (a division number, initials). */
  label: string
  hint: string
  growth: number | null
  amount: number
  onPick?: () => void
}
export interface Cluster extends Star {
  members: Star[]
}

export const W = 760
export const H = 640
export const CX = W / 2
export const CY = H / 2
export const R1 = 150
export const R2 = 232
export const BAND = 14

export interface Placed {
  star: Star
  x: number
  y: number
  r: number
  delay: number
}

export function layout(clusters: Cluster[]): { inner: Placed[]; outer: (Placed & { from: Placed })[] } {
  const total = clusters.reduce((s, c) => s + Math.max(1, c.members.length), 0) || 1
  const maxC = Math.max(1, ...clusters.map((c) => c.amount))
  const maxM = Math.max(1, ...clusters.flatMap((c) => c.members.map((m) => m.amount)))
  const gap = clusters.length > 1 ? 0.05 : 0
  let angle = -Math.PI / 2
  const inner: Placed[] = []
  const outer: (Placed & { from: Placed })[] = []
  clusters.forEach((c, ci) => {
    const span = (Math.max(1, c.members.length) / total) * (Math.PI * 2 - gap * clusters.length)
    const mid = angle + span / 2
    const node: Placed = {
      star: c,
      x: CX + Math.cos(mid) * R1,
      y: CY + Math.sin(mid) * R1,
      r: 9 + 15 * Math.sqrt(c.amount / maxC),
      delay: 120 + ci * 60,
    }
    inner.push(node)
    const n = c.members.length
    c.members.forEach((m, mi) => {
      const a = angle + ((mi + 0.5) / n) * span
      const rr = R2 + (mi % 3) * BAND
      outer.push({
        star: m,
        x: CX + Math.cos(a) * rr,
        y: CY + Math.sin(a) * rr,
        r: 2.4 + 5.2 * Math.sqrt(m.amount / maxM),
        delay: 300 + (mi / Math.max(1, n)) * 700 + ci * 40,
        from: node,
      })
    })
    angle += span + gap
  })
  return { inner, outer }
}
