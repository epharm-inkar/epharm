import { Snowflake } from 'lucide-react'
import { useLearnerT } from '@/features/learner/learner-i18n'
import { setSnow, useSnow, type NewYearSeason } from './newYear'
import { WinterScene } from './WinterScene'

/**
 * The greeting strip on the cabinet's home page. Low, and without anything to press but the snow: on 22.12.2026 a tall
 * card with the month's bonus put «Начать курс» 160-280 px below a till screen, and people went to the bonus instead.
 */
export function NewYearHero({ season }: { season: NewYearSeason }) {
  const t = useLearnerT()
  const snow = useSnow()
  return (
    <section className="ny-hero" aria-label={t('Новогоднее поздравление')} data-testid="ny-hero">
      <WinterScene />
      <div className="ny-hero-text">
        <h2>
          {season.daysLeft > 0
            ? t('С наступающим Новым годом!')
            : t('С Новым {year} годом!', { year: season.year })}
        </h2>
        <p>
          {season.daysLeft > 0
            ? t('До праздника осталось дней: {count}', { count: season.daysLeft })
            : t('Здоровья, тепла и хороших продаж!')}
        </p>
      </div>
      <button
        type="button"
        className="ny-snow-toggle"
        aria-pressed={snow}
        aria-label={t('Падающий снег')}
        title={t('Падающий снег')}
        onClick={() => setSnow(!snow)}
      >
        <Snowflake size={18} aria-hidden="true" />
      </button>
    </section>
  )
}
