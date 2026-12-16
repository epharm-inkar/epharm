// Small pictures of the studio: the sales pulse, rings, the live sound wave, the pharmacy mosaic, rising numbers.

import { useEffect, useId, useRef, useState } from 'react'
import { growthColor, signed } from '../format'

/** A number that runs up to its value once it appears. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    const begin = from.current
    let raf = 0
    const tick = (t: number) => {
      const k = reduce ? 1 : Math.min(1, (t - start) / 1100)
      const eased = 1 - Math.pow(1 - k, 3)
      const next = begin + (value - begin) * eased
      setShown(next)
      if (k < 1) raf = requestAnimationFrame(tick)
      else from.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{format(shown)}</>
}

/** This period against the one before, day by day: a glowing line over a faint one. */
export function Pulse({ now, before, labels }: { now: number[]; before: number[]; labels: string[] }) {
  const id = useId().replace(/:/g, '')
  const w = 600
  const h = 170
  const max = Math.max(1, ...now, ...before) * 1.08
  const n = Math.max(2, now.length)
  const pt = (v: number, i: number) => [(i / (n - 1)) * w, h - (v / max) * (h - 10)] as const
  const path = (vals: number[]) => vals.map((v, i) => `${i ? 'L' : 'M'}${pt(v, i).join(',')}`).join(' ')
  const area = `${path(now)} L${w},${h} L0,${h} Z`
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h + 22}`} style={{ width: '100%', display: 'block' }} role="img" aria-label="Выручка по дням: сейчас и период раньше">
        <defs>
          <linearGradient id={`a${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6cc6ff" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#6cc6ff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`l${id}`} x1="0" x2="1">
            <stop offset="0%" stopColor="#a78bfa" />
            <stop offset="100%" stopColor="#6cc6ff" />
          </linearGradient>
        </defs>
        <path d={path(before)} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth={1.5} strokeDasharray="4 5" />
        <path d={area} fill={`url(#a${id})`} />
        <path d={path(now)} fill="none" stroke={`url(#l${id})`} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" style={{ filter: 'drop-shadow(0 0 6px rgba(108,198,255,0.6))' }} />
        {now.length > 0 && <circle cx={pt(now[now.length - 1], now.length - 1)[0]} cy={pt(now[now.length - 1], now.length - 1)[1]} r={5} fill="#fff" />}
        {labels.map((l, i) =>
          i === 0 || i === labels.length - 1 || (labels.length > 10 && i % 7 === 0) ? (
            <text key={i} x={(i / (n - 1)) * w} y={h + 18} fill="rgba(232,236,247,0.5)" fontSize="12" textAnchor={i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle'}>
              {l}
            </text>
          ) : null,
        )}
      </svg>
      <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'rgba(232,236,247,0.5)', marginTop: 4 }}>
        <span><b style={{ color: '#6cc6ff' }}>━</b> сейчас</span>
        <span>┄ период раньше</span>
      </div>
    </div>
  )
}

/** A ring that fills to a share, for the listening scores. */
export function Ring({ value, label, color }: { value: number; label: string; color: string }) {
  const r = 46
  const c = 2 * Math.PI * r
  return (
    <div style={{ textAlign: 'center' }}>
      <svg viewBox="0 0 120 120" width="120" height="120" className="hs-ring" role="img" aria-label={`${label}: ${value}%`}>
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${(c * value) / 100} ${c}`}
          transform="rotate(-90 60 60)"
          style={{ filter: `drop-shadow(0 0 6px ${color})`, transition: 'stroke-dasharray 1s' }}
        />
        <text x="60" y="67" textAnchor="middle" fill="#fff" fontSize="24" fontWeight="800">{value}%</text>
      </svg>
      <div style={{ fontSize: 13, fontWeight: 700, color: 'rgba(232,236,247,0.72)' }}>{label}</div>
    </div>
  )
}

export function Wave({ live, bars = 22 }: { live: boolean; bars?: number }) {
  return (
    <div className={`hs-wave${live ? '' : ' idle'}`} aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => (
        <i key={i} style={{ animationDelay: `${((i * 137) % 900) / 1000}s`, animationDuration: `${0.6 + ((i * 53) % 70) / 100}s` }} />
      ))}
    </div>
  )
}

/** Every pharmacy one square, coloured by its growth. */
export function Mosaic({ items }: { items: { id: string; growth: number | null; title: string }[] }) {
  return (
    <div className="hs-mosaic">
      {items.map((it, i) => (
        <i key={it.id} title={`${it.title}: ${signed(it.growth)}`} style={{ background: growthColor(it.growth), animationDelay: `${Math.min(i, 80) * 12}ms`, boxShadow: (it.growth ?? 0) <= -10 ? '0 0 8px rgba(255,92,112,0.7)' : undefined }} />
      ))}
    </div>
  )
}

/** One row of a ranked list with a bar coloured by growth. */
export function BarRow({ name, value, share, growth, delay = 0 }: { name: string; value: string; share: number; growth: number | null; delay?: number }) {
  return (
    <div className="hs-bar">
      <span className="hs-bar-name">{name}</span>
      <b style={{ textAlign: 'right', color: growthColor(growth) }}>{value}</b>
      <div className="hs-bar-track">
        <i style={{ width: `${Math.max(3, Math.min(100, share * 100))}%`, background: growthColor(growth), animationDelay: `${delay}ms` }} />
      </div>
    </div>
  )
}
