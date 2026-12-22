import './newYear.css'

/** A string of lights along the top edge of its positioned parent; four layers blink in turn. */
export function Garland({ className = '' }: { className?: string }) {
  return (
    <div className={`ny-garland ${className}`} aria-hidden="true" data-testid="ny-garland">
      <i />
      <i />
      <i />
      <i />
    </div>
  )
}

const BULBS = ['#ff5a5f', '#ffc53d', '#3ddc97', '#4db5ff']
const MAX_BULBS = 20

/** The course progress as a garland: every finished lesson lights a bulb. The count itself is in the text next to it. */
export function LessonGarland({ done, total }: { done: number; total: number }) {
  const count = Math.min(MAX_BULBS, Math.max(1, total))
  const lit = total <= 0 ? 0 : Math.floor((Math.min(done, total) / total) * count)
  const step = 400 / count
  const sag = (x: number) => 7 + Math.sin((x / 400) * Math.PI * 3) ** 2 * 8
  const wire = Array.from(
    { length: 41 },
    (_, i) => `${i ? 'L' : 'M'}${i * 10} ${sag(i * 10).toFixed(1)}`,
  ).join('')
  return (
    <svg
      className="ny-lessons"
      viewBox="0 0 400 36"
      aria-hidden="true"
      data-testid="lesson-garland"
      data-lit={lit}
    >
      <path d={wire} fill="none" stroke="#2f6b5a" strokeWidth="1.6" />
      {Array.from({ length: count }, (_, index) => {
        const x = step * (index + 0.5)
        const y = sag(x)
        const on = index < lit
        const color = BULBS[index % BULBS.length]
        return (
          <g
            key={index}
            className={on ? 'ny-bulb is-lit' : 'ny-bulb'}
            style={{ animationDelay: `${index * 90}ms` }}
          >
            {on && <circle cx={x} cy={y + 9} r="10" fill={color} opacity="0.22" />}
            <rect x={x - 2} y={y} width="4" height="4" rx="1" fill="#2f6b5a" />
            <ellipse cx={x} cy={y + 9} rx="4.2" ry="5.6" fill={on ? color : '#d5dfe1'} />
            {on && <ellipse cx={x - 1.3} cy={y + 7} rx="1.1" ry="1.8" fill="#fff" opacity="0.75" />}
          </g>
        )
      })}
    </svg>
  )
}
