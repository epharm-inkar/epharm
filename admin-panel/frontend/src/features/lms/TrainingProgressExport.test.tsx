import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import TrainingProgressExport from './TrainingProgressExport'

const seen: Record<string, unknown>[] = []
vi.mock('@/features/reports/ReportDownloadButton', () => ({
  default: (props: Record<string, unknown>) => {
    seen.push(props)
    return (
      <span data-testid="download">{String((props.params as Record<string, string>).columns)}</span>
    )
  },
}))

describe('TrainingProgressExport', () => {
  it('sends the ticked columns, FIO optional and certificate link on request', () => {
    render(<TrainingProgressExport allowed filter={{ programId: 'p1' }} />)
    fireEvent.click(screen.getByRole('button', { name: /Прохождение в Excel/ }))
    expect(screen.getByTestId('download').textContent).toBe(
      'fio,pharmacy,city,program,status,progress,score,due,completed',
    )
    fireEvent.click(screen.getByLabelText('ФИО'))
    fireEvent.click(screen.getByLabelText('Ссылка на сертификат'))
    expect(screen.getByTestId('download').textContent).toBe(
      'pharmacy,city,program,status,progress,score,due,completed,certificateLink',
    )
    const last = seen.at(-1) as { path: string; params: Record<string, string> }
    expect(last.path).toBe('/api/admin/training/exports/progress.xlsx')
    expect(last.params.programId).toBe('p1')
  })

  it('refuses an empty column set', () => {
    render(<TrainingProgressExport allowed />)
    fireEvent.click(screen.getByRole('button', { name: /Прохождение в Excel/ }))
    for (const label of [
      'ФИО',
      'Аптека',
      'Город',
      'Курс',
      'Статус',
      'Прогресс, %',
      'Балл',
      'Срок',
      'Завершил',
    ])
      fireEvent.click(screen.getByLabelText(label))
    expect((seen.at(-1) as { invalid?: string }).invalid).toBe('Отметьте хотя бы одну колонку')
  })
})
