import { Info } from 'lucide-react'
import { useLearnerT } from './learner-i18n'

/**
 * 03.12.2026, owner: pharmacists sell and see 0 on the balance. Until ePharm is officially in every pharmacy the sums are
 * not real: the bonuses are counted and come to the balance after the launch. The till window says the same.
 */
export function PreLaunchNote({ className = '' }: { className?: string }) {
  const t = useLearnerT()
  return (
    <div
      role="note"
      data-testid="pre-launch-note"
      className={`relative z-10 flex gap-2.5 rounded-2xl bg-[#FFF8E6] p-3.5 text-left text-[#6B5A35] ${className}`}
    >
      <Info size={18} className="mt-0.5 shrink-0 text-[#B27A00]" aria-hidden="true" />
      <div className="min-w-0">
        <div className="text-sm font-extrabold text-[#7A5200]">
          {t('Бонусы появятся после запуска ePharm')}
        </div>
        <p className="mt-0.5 text-[13px] leading-5">
          {t(
            'Сейчас здесь не настоящая сумма. Ваши продажи и бонусы считаются и никуда не пропадут: на балансе они появятся, когда ePharm официально установят во всех аптеках. Извините за временные неудобства.',
          )}
        </p>
      </div>
    </div>
  )
}

/** On «Бонусы» the sums are the counted ones; only the balance is empty yet. */
export function PreLaunchEarnNote() {
  const t = useLearnerT()
  return (
    <div
      role="note"
      data-testid="pre-launch-earn-note"
      className="flex gap-2.5 rounded-2xl border border-[#F3DDA6] bg-[#FFF8E6] p-3.5 text-[#6B5A35]"
    >
      <Info size={18} className="mt-0.5 shrink-0 text-[#B27A00]" aria-hidden="true" />
      <p className="min-w-0 text-[13px] leading-5">
        {t(
          'Эти бонусы посчитаны по вашим продажам. На балансе они появятся, когда ePharm официально установят во всех аптеках.',
        )}
      </p>
    </div>
  )
}
