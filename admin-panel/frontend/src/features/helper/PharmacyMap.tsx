import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { growth, money, pharmacyLabel, signed, tone } from './format'
import type { HelperPharmacy, HelperReport, HelperRole } from './helperApi'
import { squarify } from './treemap'

interface Unit {
  key: string
  title: string
  sub: string
  amount: number
  amountBefore: number
  drill: { role: HelperRole; id: string } | null
}

function units(report: HelperReport): Unit[] {
  if (report.scope.role === 'director') {
    const groups = new Map<string, HelperPharmacy[]>()
    report.pharmacies.forEach((p) => {
      const k = p.division === null ? '—' : String(p.division)
      groups.set(k, [...(groups.get(k) ?? []), p])
    })
    return [...groups.entries()].map(([k, list]) => ({
      key: `d${k}`,
      title: k === '—' ? 'Без дивизиона' : `Дивизион ${k}`,
      sub: k === '—' ? `${list.length} точек` : list[0]?.director || `${list.length} аптек`,
      amount: list.reduce((a, p) => a + p.figures.amount, 0),
      amountBefore: list.reduce((a, p) => a + p.figures.amountBefore, 0),
      drill: k === '—' ? null : { role: 'division', id: k },
    }))
  }
  return report.pharmacies.map((p) => ({
    key: `p${p.profileId}`,
    title: `№ ${p.number}`,
    sub: pharmacyLabel(p),
    amount: p.figures.amount,
    amountBefore: p.figures.amountBefore,
    drill: { role: 'pharmacy', id: String(p.profileId) },
  }))
}

/** The width of an element that may mount later than the component (a callback ref, not an effect on mount). */
function useWidth<T extends HTMLElement>() {
  const [width, setWidth] = useState(0)
  const observer = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: T | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) return
    setWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    observer.current = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.current.observe(el)
  }, [])
  useEffect(() => () => observer.current?.disconnect(), [])
  return [ref, width] as const
}

interface Props {
  report: HelperReport
  onDrill: (role: HelperRole, id: string) => void
}

/** Every pharmacy (or division) as a tile: the size is what it sells, the colour how it changed against the days before. */
export function PharmacyMap({ report, onDrill }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const list = useMemo(() => units(report), [report])
  const height = width < 640 ? 260 : 340
  const tiles = useMemo(
    () => squarify(list.map((u) => ({ value: u.amount, data: u })), width, height),
    [list, width, height],
  )
  const changes = list
    .filter((u) => u.amountBefore > 0)
    .map((u) => ({ ...u, diff: u.amount - u.amountBefore }))
  const falling = [...changes].sort((a, b) => a.diff - b.diff).filter((u) => u.diff < 0).slice(0, 5)
  const rising = [...changes].sort((a, b) => b.diff - a.diff).filter((u) => u.diff > 0).slice(0, 5)

  if (report.scope.role === 'pharmacy') return null

  return (
    <div>
      <div ref={ref} className="helper-map" style={{ height }} role="list" aria-label="Карта продаж">
        {tiles.map((t) => {
          const g = growth(t.data.amount, t.data.amountBefore)
          const big = t.w > 92 && t.h > 64
          const mid = t.w > 46 && t.h > 24
          const tall = t.w > 46 && t.h > 44
          return (
            <button
              type="button"
              role="listitem"
              key={t.data.key}
              disabled={!t.data.drill}
              onClick={() => t.data.drill && onDrill(t.data.drill.role, t.data.drill.id)}
              title={`${t.data.title} · ${t.data.sub}\n${money(t.data.amount)} · ${signed(g)}`}
              className={`helper-tile tone-${report.complete ? tone(g) : 'none'}`}
              style={{ left: t.x, top: t.y, width: t.w, height: t.h }}
            >
              {mid && <span className="helper-tile-title">{t.data.title}</span>}
              {big && <span className="helper-tile-sub">{t.data.sub}</span>}
              {tall && <span className="helper-tile-g">{report.complete ? signed(g) : money(t.data.amount)}</span>}
            </button>
          )
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-ink-400">
        <span>Размер: продажи. Цвет: к прошлым {report.days} дням</span>
        <span className="helper-legend" aria-hidden>
          {(['down3', 'down2', 'down1', 'flat', 'up1', 'up2', 'up3'] as const).map((k) => (
            <i key={k} className={`tone-${k}`} />
          ))}
        </span>
        <span>−15% … +15%</span>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        {[
          { title: 'Сильнее всего просели', items: falling },
          { title: 'Лучше всего растут', items: rising },
        ].map((col) => (
          <div key={col.title}>
            <h3 className="mb-2 text-[13px] font-bold text-ink-700">{col.title}</h3>
            {!col.items.length && <p className="text-[13px] text-ink-400">Нет</p>}
            <ul className="space-y-1.5">
              {col.items.map((u) => (
                <li key={u.key}>
                  <button
                    type="button"
                    disabled={!u.drill}
                    onClick={() => u.drill && onDrill(u.drill.role, u.drill.id)}
                    className="helper-row"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink-800">{u.title}</span>
                      <span className="block truncate text-[12px] text-ink-400">{u.sub}</span>
                    </span>
                    <span className="text-right">
                      <span className="block font-semibold text-ink-800">{money(u.diff)}</span>
                      <span className={`helper-delta tone-${tone(growth(u.amount, u.amountBefore))}`}>
                        {signed(growth(u.amount, u.amountBefore))}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}
