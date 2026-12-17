import { useState } from 'react'
import ReportDownloadButton from '@/features/reports/ReportDownloadButton'
import { Button } from '@/ui'

/** «Прохождение обучения» в Excel (17.12.2026): админ сам выбирает колонки, ФИО и ссылки на сертификаты по желанию. */
const PROGRESS_COLUMNS: { key: string; label: string; byDefault: boolean }[] = [
  { key: 'fio', label: 'ФИО', byDefault: true },
  { key: 'pharmacy', label: 'Аптека', byDefault: true },
  { key: 'city', label: 'Город', byDefault: true },
  { key: 'program', label: 'Курс', byDefault: true },
  { key: 'status', label: 'Статус', byDefault: true },
  { key: 'progress', label: 'Прогресс, %', byDefault: true },
  { key: 'score', label: 'Балл', byDefault: true },
  { key: 'required', label: 'Обязательный', byDefault: false },
  { key: 'due', label: 'Срок', byDefault: true },
  { key: 'started', label: 'Начал', byDefault: false },
  { key: 'completed', label: 'Завершил', byDefault: true },
  { key: 'certificate', label: 'Номер сертификата', byDefault: false },
  { key: 'certificateLink', label: 'Ссылка на сертификат', byDefault: false },
]

export default function TrainingProgressExport({
  allowed,
  filter = {},
}: {
  allowed: boolean
  filter?: { format?: string; status?: string; programId?: string }
}) {
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<string[]>(
    PROGRESS_COLUMNS.filter((c) => c.byDefault).map((c) => c.key),
  )
  const toggle = (key: string) =>
    setChosen((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]))
  const columns = PROGRESS_COLUMNS.filter((c) => chosen.includes(c.key)).map((c) => c.key)
  return (
    <div className="flex flex-col items-start gap-2">
      <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        Прохождение в Excel: выбрать колонки
      </Button>
      {open && (
        <div className="rounded-lg border border-ink-200 p-3">
          <fieldset className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
            <legend className="mb-2 text-[12px] text-ink-500">Что попадёт в файл</legend>
            {PROGRESS_COLUMNS.map((c) => (
              <label key={c.key} className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={chosen.includes(c.key)}
                  onChange={() => toggle(c.key)}
                />
                {c.label}
              </label>
            ))}
          </fieldset>
          <div className="mt-3">
            <ReportDownloadButton
              allowed={allowed}
              path="/api/admin/training/exports/progress.xlsx"
              params={{ ...filter, columns: columns.join(',') }}
              filename="training-progress.xlsx"
              label="Скачать Excel"
              invalid={columns.length === 0 ? 'Отметьте хотя бы одну колонку' : undefined}
              note="Одна строка на человека и курс, по выбранным курсу, статусу и формату."
            />
            {!allowed && (
              <p className="mt-1 text-[11px] text-ink-500">Нет права на выгрузку назначений</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
