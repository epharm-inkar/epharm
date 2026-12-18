import { TRAINING_NAVIGATION, type TrainingTab } from '@/app/trainingNavigation'

/** «Курсы» and «Сертификаты», the whole training section since 17.12.2026 (owner). */
export function TrainingTabs({
  value,
  onChange,
}: {
  value: TrainingTab
  onChange: (tab: TrainingTab) => void
}) {
  return (
    <nav aria-label="Разделы обучения" className="hairline flex items-end gap-5 border-b">
      {TRAINING_NAVIGATION.map((item) => (
        <button
          key={item.value}
          type="button"
          data-training-tab={item.value}
          aria-current={value === item.value ? 'page' : undefined}
          className={`tab flex-none whitespace-nowrap ${value === item.value ? 'active' : ''}`}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </button>
      ))}
    </nav>
  )
}
