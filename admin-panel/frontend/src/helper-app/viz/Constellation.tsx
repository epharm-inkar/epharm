// The network as a constellation: the viewer in the centre, divisions (or managers) on the inner ring, every
// pharmacy a star on the outer band. Colour is growth (red falls, green grows), size is revenue. Pure SVG.

import { useMemo, useState } from 'react'
import { compact, growthColor, signed } from '../format'
import { CX, CY, H, R1, R2, BAND, W, layout, type Cluster, type Placed } from './layout'

export type { Cluster, Star } from './layout'

export function Constellation({ center, clusters }: { center: { title: string; growth: number | null }; clusters: Cluster[] }) {
  const { inner, outer } = useMemo(() => layout(clusters), [clusters])
  const [tip, setTip] = useState<Placed | null>(null)
  const falling = useMemo(
    () => [...outer].filter((p) => (p.star.growth ?? 0) <= -10).sort((a, b) => (a.star.growth ?? 0) - (b.star.growth ?? 0)).slice(0, 24),
    [outer],
  )
  const show = (p: Placed) => () => setTip(p)
  const hide = () => setTip(null)
  const key = (p: Placed) => (e: React.KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && p.star.onPick) {
      e.preventDefault()
      p.star.onPick()
    }
  }

  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Карта сети: цвет показывает рост или падение продаж">
        <defs>
          <radialGradient id="hs-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff" stopOpacity="0.95" />
            <stop offset="35%" stopColor={growthColor(center.growth)} stopOpacity="0.9" />
            <stop offset="100%" stopColor={growthColor(center.growth)} stopOpacity="0" />
          </radialGradient>
          <linearGradient id="hs-sweep" x1="0" x2="1">
            <stop offset="0%" stopColor="#6cc6ff" stopOpacity="0" />
            <stop offset="100%" stopColor="#6cc6ff" stopOpacity="0.16" />
          </linearGradient>
        </defs>
        {[R1, R2 + BAND, R2 + BAND * 3.2].map((r) => (
          <circle key={r} cx={CX} cy={CY} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeDasharray="2 6" />
        ))}
        <g className="hs-sweep" style={{ transformOrigin: `${CX}px ${CY}px` }}>
          <path d={`M${CX},${CY} L${CX + R2 + 60},${CY} A${R2 + 60},${R2 + 60} 0 0,0 ${CX + (R2 + 60) * Math.cos(-0.6)},${CY + (R2 + 60) * Math.sin(-0.6)} Z`} fill="url(#hs-sweep)" />
        </g>
        <g>
          {outer.map((p) => (
            <path
              key={`l${p.star.id}`}
              d={`M${p.from.x},${p.from.y} Q${(p.from.x + p.x) / 2 + (CX - p.x) * 0.08},${(p.from.y + p.y) / 2 + (CY - p.y) * 0.08} ${p.x},${p.y}`}
              stroke={growthColor(p.star.growth)}
              strokeOpacity={0.16}
              fill="none"
            />
          ))}
          {inner.map((p) => (
            <line key={`c${p.star.id}`} x1={CX} y1={CY} x2={p.x} y2={p.y} stroke={growthColor(p.star.growth)} strokeOpacity={0.4} strokeWidth={1.5} />
          ))}
        </g>
        {falling.map((p) => (
          <circle key={`p${p.star.id}`} className="hs-pulse" cx={p.x} cy={p.y} r={p.r + 1} fill="none" stroke="#ff5c70" strokeWidth={1.2} style={{ animationDelay: `${(p.delay % 2000) + 600}ms` }} />
        ))}
        {outer.map((p) => (
          <circle
            key={p.star.id}
            className="hs-node hs-node-in"
            cx={p.x}
            cy={p.y}
            r={p.r}
            fill={growthColor(p.star.growth)}
            style={{ animationDelay: `${p.delay}ms`, opacity: tip && tip !== p ? 0.55 : 1 }}
            tabIndex={p.star.onPick ? 0 : -1}
            onMouseEnter={show(p)}
            onMouseLeave={hide}
            onFocus={show(p)}
            onBlur={hide}
            onClick={p.star.onPick}
            onKeyDown={key(p)}
            aria-label={`${p.star.label}: ${signed(p.star.growth)}`}
          />
        ))}
        <circle cx={CX} cy={CY} r={58} fill="url(#hs-core)" opacity={0.5} />
        <circle cx={CX} cy={CY} r={30} fill="rgba(10,14,28,0.85)" stroke="rgba(255,255,255,0.3)" />
        <text x={CX} y={CY + 6} textAnchor="middle" fill={growthColor(center.growth)} fontSize="17" fontWeight="800">
          {signed(center.growth)}
        </text>
        {inner.map((p) => (
          <g
            key={p.star.id}
            className="hs-node hs-node-in"
            style={{ animationDelay: `${p.delay}ms` }}
            tabIndex={p.star.onPick ? 0 : -1}
            role={p.star.onPick ? 'button' : undefined}
            onMouseEnter={show(p)}
            onMouseLeave={hide}
            onFocus={show(p)}
            onBlur={hide}
            onClick={p.star.onPick}
            onKeyDown={key(p)}
            aria-label={`${p.star.label}: ${signed(p.star.growth)}`}
          >
            <circle cx={p.x} cy={p.y} r={p.r + 6} fill={growthColor(p.star.growth)} opacity={0.18} />
            <circle cx={p.x} cy={p.y} r={p.r} fill="rgba(10,14,28,0.9)" stroke={growthColor(p.star.growth)} strokeWidth={2.5} />
            <text x={p.x} y={p.y + 4} textAnchor="middle" fill="#fff" fontSize={p.r > 16 ? 12 : 10} fontWeight="800">
              {p.star.label}
            </text>
          </g>
        ))}
      </svg>
      {tip && (
        <div className="hs-tip" style={{ left: `${(tip.x / W) * 100}%`, top: `${(tip.y / H) * 100}%` }}>
          <div style={{ fontWeight: 800 }}>{tip.star.hint}</div>
          <div style={{ color: growthColor(tip.star.growth), fontWeight: 800, fontSize: 18 }}>{signed(tip.star.growth)}</div>
          <div className="hs-muted">{compact(tip.star.amount)} ₸ за период</div>
          {tip.star.onPick && <div style={{ color: '#6cc6ff', fontWeight: 700, marginTop: 4 }}>Нажмите, чтобы открыть</div>}
        </div>
      )}
    </div>
  )
}
