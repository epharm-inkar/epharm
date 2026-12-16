// Small pictures of the studio: rings, the live sound wave, ranked bars.

import { growthColor } from '../format'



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
