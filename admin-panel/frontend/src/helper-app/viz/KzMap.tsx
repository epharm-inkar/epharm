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
    <svg viewBox={`${f.x} ${f.y} ${f.w} ${f.h}`} role="img" aria-label="Карта Казахстана: города сети, цвет показывает рост или падение продаж">
      <path d={KZ_PATH} fill="#f4f5f7" stroke="#d0d5dd" strokeWidth={1.2 * k} strokeLinejoin="round" />
      {ordered.map((c) => {
        const r = (5 + 17 * Math.sqrt(c.amount / max)) * k
        const on = selected === c.name
        return (
          <g
            key={c.name}
            className="hs-map-city"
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
            {on && <circle cx={c.x} cy={c.y} r={r + 5 * k} fill="none" stroke="#1d4ed8" strokeWidth={2.5 * k} />}
            <circle cx={c.x} cy={c.y} r={r} fill={growthColor(c.growth)} fillOpacity={0.7} stroke="#fff" strokeWidth={1.5 * k} />
            {labelled.has(c.name) && (
              <text x={c.x} y={c.y - r - 6 * k} textAnchor="middle" fontSize={12 * k} fontWeight={600} fill="#101828" style={{ paintOrder: 'stroke', stroke: '#fff', strokeWidth: 3.5 * k }}>
                {c.name} <tspan fill={growthColor(c.growth)}>{signed(c.growth)}</tspan>
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
