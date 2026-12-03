import { useEffect, useRef, useState } from 'react'

export type CoveragePoint = { date: string; values: Record<string, number> }
export type CoverageSeries = {
  key: string
  label: string
  /** CSS colour of the mark; text never takes it (labels stay in ink). */
  color: string
  /** A reference line (the total) is dashed and quiet; a data series is solid. */
  reference?: boolean
  format?: (value: number) => string
}

/** The admin accent (brand terracotta) for the data line, a quiet grey for the total, ink for a second measure. */
export const COVERAGE_ACCENT = '#B95336'
export const COVERAGE_REFERENCE = '#8A8A84'
export const COVERAGE_SECONDARY = '#4D4A45'

const HEIGHT = 220
const PAD = { top: 14, bottom: 26 }
const TICK_SIZE = 11
const LABEL_SIZE = 12
/** Between the scale and the plot, and between the last point and its label. */
const GAP = 8
/** Below this width the last values go above the plot: beside it they would leave no room for the lines. */
const NARROW = 480
const LEGEND_LINE = 20

let measureContext: CanvasRenderingContext2D | null | undefined

/** The drawn width of a label in the page font; where there is no canvas (tests), a safe estimate. */
function textWidth(text: string, size: number, weight: number, font: string): number {
  if (measureContext === undefined) {
    measureContext =
      typeof document === 'undefined' || typeof CanvasRenderingContext2D === 'undefined'
        ? null
        : document.createElement('canvas').getContext('2d')
  }
  if (!measureContext) return text.length * size * 0.64
  measureContext.font = `${weight} ${size}px ${font}`
  return measureContext.measureText(text).width
}

/** The font of the page as it is loaded: labels measured before the web font arrives come out narrower. */
function usePageFont(ref: React.RefObject<HTMLElement | null>) {
  const [font, setFont] = useState('sans-serif')
  useEffect(() => {
    let live = true
    const read = () => {
      if (live && ref.current) setFont(getComputedStyle(ref.current).fontFamily || 'sans-serif')
    }
    read()
    const ready = document.fonts?.ready
    // A new string even when the family is the same one: the second pass measures with the loaded font.
    void ready?.then(() => {
      if (live && ref.current)
        setFont(`${getComputedStyle(ref.current).fontFamily || 'sans-serif'}, sans-serif`)
    })
    return () => {
      live = false
    }
  }, [ref])
  return font
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(640)
  useEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(280, entry.contentRect.width)),
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}

function niceMax(value: number, counts = false): number {
  if (value <= 0) return 1
  // Small counts (a few sales a day): a top of 4 or 8 keeps every grid line on a whole number.
  if (counts && value <= 8) return value <= 4 ? 4 : 8
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((candidate) => candidate * power >= value / 4) ?? 10
  return Math.ceil(value / (step * power)) * step * power
}

const fmt = (s: CoverageSeries, value: number) => (s.format ? s.format(value) : value.toLocaleString('ru-RU'))

const ticksOf = (top: number) => [0, 0.25, 0.5, 0.75, 1].map((share) => top * share)

const tickLabel = (series: CoverageSeries[], tick: number) =>
  series[0]?.format ? series[0].format(tick) : Math.round(tick).toLocaleString('ru-RU')

function scaleTop(points: CoveragePoint[], series: CoverageSeries[]): number {
  return niceMax(
    Math.max(1, ...points.flatMap((point) => series.map((s) => point.values[s.key] ?? 0))),
    series.every((s) => !s.format),
  )
}

/** «6,3% доля чеков»: the last value of every line with its name. */
const lastLabels = (points: CoveragePoint[], series: CoverageSeries[]) =>
  series.map((s) => `${fmt(s, points[points.length - 1]?.values[s.key] ?? 0)} ${s.label}`)

const dayLabel = (iso: string) => {
  const [, month, day] = iso.split('-')
  return `${day}.${month}`
}

/**
 * One measure per chart (no second axis): a line per series with its name and last value at the
 * right end, a recessive grid, and a crosshair that snaps to the nearest day with every series in
 * one tooltip. The table under the charts carries the same numbers without hovering.
 */
export function CoverageChart({
  points,
  series,
  max,
  title,
  peer,
  hover: sharedHover,
  onHover,
}: {
  points: CoveragePoint[]
  series: CoverageSeries[]
  /** Fixed top of the scale (100 for percents); otherwise a round number above the data. */
  max?: number
  title: string
  /** Another chart over the same days: both take the wider margins, so a day stands at the same place in both. */
  peer?: { points: CoveragePoint[]; series: CoverageSeries[] }
  /** The day under the pointer, when two charts share it; without them the chart keeps its own. */
  hover?: number | null
  onHover?: (index: number | null) => void
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const font = usePageFont(ref)
  const [ownHover, setOwnHover] = useState<number | null>(null)
  const hover = onHover ? (sharedHover ?? null) : ownHover
  const setHover = onHover ?? setOwnHover
  const top = max ?? scaleTop(points, series)
  const ticks = ticksOf(top)
  const tickText = (tick: number) => tickLabel(series, tick)
  const last = points.length - 1
  // The margins follow the longest label: «3 000 000 ₸» is twice as wide as «1 500», and a fixed
  // margin let it run over the edge of the card.
  const widest = (texts: string[], size: number, weight: number) =>
    Math.max(0, ...texts.map((text) => textWidth(text, size, weight, font)))
  const endLabels = [...lastLabels(points, series), ...(peer ? lastLabels(peer.points, peer.series) : [])]
  const endWidth = widest(endLabels, LABEL_SIZE, 700)
  const narrow = width < NARROW || endWidth > width * 0.3
  const legendHeight = narrow ? series.length * LEGEND_LINE : 0
  const peerTicks = peer ? ticksOf(scaleTop(peer.points, peer.series)).map((tick) => tickLabel(peer.series, tick)) : []
  const left = Math.max(40, Math.ceil(widest([...ticks.map(tickText), ...peerTicks], TICK_SIZE, 400)) + GAP + 2)
  const right = narrow ? 18 : Math.max(48, Math.ceil(endWidth) + GAP + 4)
  const plotTop = PAD.top + legendHeight
  const height = HEIGHT + legendHeight
  const plotWidth = Math.max(40, width - left - right)
  const plotHeight = HEIGHT - PAD.top - PAD.bottom
  const x = (index: number) =>
    left + (points.length <= 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth)
  const y = (value: number) => plotTop + plotHeight - (value / top) * plotHeight
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(plotWidth / 64))))
  // End labels never print over each other: equal last values (0 and 0) stack 14 px apart, upwards,
  // so the lowest stays on its line and none drops onto the day labels.
  const labelY = new Map<string, number>()
  series
    .map((s) => ({ key: s.key, y: y(points[last]?.values[s.key] ?? 0) + 4 }))
    .sort((a, b) => b.y - a.y)
    .reduce((prev, item) => {
      const placed = prev == null ? item.y : Math.min(item.y, prev - 14)
      labelY.set(item.key, placed)
      return placed
    }, null as number | null)

  const onMove = (event: React.PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const relative = (event.clientX - box.left) / Math.max(1, box.width)
    setHover(Math.round(Math.min(1, Math.max(0, relative)) * Math.max(0, points.length - 1)))
  }

  return (
    // w-0 min-w-full: as wide as the card, but the drawing itself never keeps a grid column wide (phone, 02.12.2026).
    <div ref={ref} className="relative w-0 min-w-full">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={title}
        className="block overflow-visible"
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={left}
              x2={left + plotWidth}
              y1={y(tick)}
              y2={y(tick)}
              stroke="#ECECE9"
              strokeWidth={1}
            />
            <text
              x={left - GAP}
              y={y(tick) + 4}
              textAnchor="end"
              fontSize={TICK_SIZE}
              fill="#8A8A84"
            >
              {tickText(tick)}
            </text>
          </g>
        ))}
        {points.map((point, index) =>
          // The last day is always named; a regular label too close to it would print over it.
          (index % labelEvery === 0 && last - index >= Math.ceil(labelEvery / 2)) ||
          index === last ? (
            <text
              key={point.date}
              x={x(index)}
              y={height - 6}
              textAnchor="middle"
              fontSize={11}
              fill="#8A8A84"
            >
              {dayLabel(point.date)}
            </text>
          ) : null,
        )}
        {series.map((s, seriesIndex) => {
          const path = points
            .map(
              (point, index) =>
                `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(point.values[s.key] ?? 0).toFixed(1)}`,
            )
            .join(' ')
          const lastValue = points[last]?.values[s.key] ?? 0
          return (
            <g key={s.key}>
              <path
                d={path}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeDasharray={s.reference ? '5 4' : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {points.length > 0 && (
                <>
                  {!s.reference && (
                    <circle
                      cx={x(last)}
                      cy={y(lastValue)}
                      r={4}
                      fill={s.color}
                      stroke="#fff"
                      strokeWidth={2}
                    />
                  )}
                  {narrow && (
                    <line
                      x1={0}
                      x2={14}
                      y1={seriesIndex * LEGEND_LINE + 8}
                      y2={seriesIndex * LEGEND_LINE + 8}
                      stroke={s.color}
                      strokeWidth={2}
                      strokeDasharray={s.reference ? '5 4' : undefined}
                    />
                  )}
                  <text
                    x={narrow ? 20 : x(last) + GAP}
                    y={narrow ? seriesIndex * LEGEND_LINE + 12 : (labelY.get(s.key) ?? y(lastValue) + 4)}
                    fontSize={LABEL_SIZE}
                    fontWeight={700}
                    fill="#2B2B28"
                  >
                    {fmt(s, lastValue)}
                    <tspan fontWeight={500} fill="#6B6B65">{` ${s.label}`}</tspan>
                  </text>
                </>
              )}
            </g>
          )
        })}
        {hover !== null && points[hover] && (
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1={plotTop}
            y2={plotTop + plotHeight}
            stroke="#B8B8B2"
            strokeWidth={1}
          />
        )}
        <rect
          x={left}
          y={plotTop}
          width={Math.max(1, plotWidth)}
          height={plotHeight}
          fill="transparent"
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      {hover !== null && points[hover] && (
        <div
          className="pointer-events-none absolute z-10 min-w-[150px] max-w-full whitespace-nowrap rounded-lg border border-ink-100 bg-white px-3 py-2 text-[12px] shadow-lg"
          style={{
            left: Math.max(0, Math.min(width - Math.max(170, endWidth + 46), x(hover) + 10)),
            top: 8 + legendHeight,
          }}
        >
          <div className="mb-1 font-semibold text-ink-500">{dayLabel(points[hover].date)}</div>
          {series.map((s) => (
            <div key={s.key} className="flex items-center gap-2">
              <span
                className="inline-block h-0.5 w-3"
                style={{
                  background: s.color,
                  borderTop: s.reference ? `2px dashed ${s.color}` : undefined,
                }}
              />
              <strong className="text-ink-900">{fmt(s, points[hover].values[s.key] ?? 0)}</strong>
              <span className="text-ink-500">{s.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
