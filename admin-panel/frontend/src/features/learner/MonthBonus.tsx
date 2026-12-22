import { useEffect, useState } from 'react'
import { ChevronRight, Coins } from 'lucide-react'
import { useLearnerT } from './learner-i18n'
import type { EarnFetch, EarnSummary } from './earn/earnTypes'

const DURATION_MS = 700

/** Counts up to the value once; with «reduce motion» the value is there at once. */
function useCountUp(value: number) {
  const [shown, setShown] = useState(value)
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true) return
    let frame = 0
    const started = performance.now()
    const step = (now: number) => {
      const part = Math.min(1, (now - started) / DURATION_MS)
      setShown(Math.round(value * (1 - (1 - part) ** 3)))
      if (part < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return shown
}

function Amount({ value }: { value: number }) {
  const shown = useCountUp(value)
  return (
    <>
      <span aria-hidden="true">{shown.toLocaleString('ru-RU')} ₸</span>
      <span className="sr-only">{value.toLocaleString('ru-RU')} ₸</span>
    </>
  )
}

/**
 * The bonus of the month on the home page (INK-681): the balance shows 0 until the launch, while the counted bonus was
 * only on «Бонусы», one tap away from most people. Silent while loading and on an error: the figure is an extra here.
 */
export function MonthBonus({ fetchJson, onOpen }: { fetchJson: EarnFetch; onOpen: () => void }) {
  const t = useLearnerT()
  const [earned, setEarned] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    fetchJson<EarnSummary>('/api/mobile/me/earn/summary?period=month')
      .then((summary) => {
        if (alive && typeof summary?.earnedKzt === 'number') setEarned(summary.earnedKzt)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [fetchJson])
  if (earned === null) return null
  return (
    <button type="button" className="month-bonus" onClick={onOpen} data-testid="month-bonus">
      <Coins size={22} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block text-xs font-semibold opacity-80">
          {earned > 0 ? t('Бонус за месяц') : t('Начните с первой продажи')}
        </span>
        <span className="block text-xl font-bold leading-6 tabular-nums">
          {earned > 0 ? <Amount value={earned} /> : t('Товары с бонусом')}
        </span>
      </span>
      <ChevronRight size={18} className="shrink-0 opacity-70" aria-hidden="true" />
    </button>
  )
}
