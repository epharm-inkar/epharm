// Map of Kazakhstan: a circle per city, its size is revenue and its colour is growth. The map zooms to the cities
// of the chosen view, so a division head or a manager sees only their own region.

import { frame, type MapCity } from '../geo'
import { KZ_PATH, KZ_WIDTH } from '../kz-outline'

export type { MapCity } from '../geo'
import { growthColor, signed } from '../format'

const LABELS = 10

export function KzMap({ cities, selected, onSelect }: { cities: MapCity[]; selected: string | null; onSelect: (name: string | null) => void }) {
  const f = frame(cities)
  const k = f.w / (KZ_WIDTH + 52)
  const max = Math.max(1, ...cities.map((c) => c.amount))
  const labelled = new Set([...cities].sort((a, b) => b.amount - a.amount).slice(0, LABELS).map((c) => c.name))
  if (selected) labelled.add(selected)
  const ordered = [...cities].sort((a, b) => b.amount - a.amount)

  return (
    <svg viewBox={`${f.x} ${f.y} ${f.w} ${f.h}`} style={{ width: '100%', display: 'block' }} role="img" aria-label="Карта Казахстана: города сети, цвет показывает рост или падение продаж">
      <path d={KZ_PATH} fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.28)" strokeWidth={1.2 * k} strokeLinejoin="round" />
      {ordered.map((c, i) => {
        const r = (5 + 17 * Math.sqrt(c.amount / max)) * k
        const on = selected === c.name
        return (
          <g
            key={c.name}
            className="hs-city"
            style={{ animationDelay: `${i * 40}ms` }}
            role="button"
            tabIndex={0}
            aria-pressed={on}
            aria-label={`${c.name}: ${signed(c.growth)}, ${c.pharmacies} аптек`}
            onClick={() => onSelect(on ? null : c.name)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelect(on ? null : c.name)
              }
            }}
          >
            <circle cx={c.x} cy={c.y} r={r + 5 * k} fill={growthColor(c.growth)} opacity={on ? 0.35 : 0.14} />
            <circle cx={c.x} cy={c.y} r={r} fill={growthColor(c.growth)} fillOpacity={0.85} stroke={on ? '#fff' : 'rgba(10,14,28,0.8)'} strokeWidth={(on ? 2 : 1) * k} />
            {labelled.has(c.name) && (
              <text x={c.x} y={c.y - r - 6 * k} textAnchor="middle" fontSize={11 * k} fontWeight={700} fill="#fff" style={{ paintOrder: 'stroke', stroke: 'rgba(7,11,22,0.85)', strokeWidth: 3 * k }}>
                {c.name} <tspan fill={growthColor(c.growth)}>{signed(c.growth)}</tspan>
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
