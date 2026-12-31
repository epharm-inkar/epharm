import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import type { CourseDto, TrainingProgramDto, TrainingReportDto } from '@/lib/api-types'
import { api } from '@/lib/api'
import { TrainingReport } from './TrainingReport'
import { NO_FILTERS, PRESETS, choiceOf, loadChoice, problemOf, reportFilename, reportQuery, saveChoice } from './reportOptions'

const [heads, passed, producer] = PRESETS.course

const course = { id: 'c1', title: 'Петровакс: 7 решений', status: 'published' } as CourseDto
const program = { id: 'p1', name: 'П', status: 'published', onlineCourseId: 'c1', assignments: 1055 } as TrainingProgramDto

const report: TrainingReportDto = {
  title: 'П',
  generatedAt: '2026-12-22T12:00:00Z',
  people: 1055,
  counts: { passed: 164, started: 40, not_started: 851 },
  outsidePeriod: 0,
  excluded: 8,
  daily: [],
  cities: ['Алматы', 'Астана'],
  networks: ['JNK-фарм'],
  divisions: [
    { number: 1, director: 'Глава Один' },
    { number: 10, director: 'Глава Десять' },
    { number: 0, director: 'Дивизион не указан' },
  ],
  managers: [
    { name: 'Вторая Б. Б.', divisions: [10] },
    { name: 'Первая А. А.', divisions: [1] },
  ],
  sheets: [
    {
      key: 'people',
      name: 'Прошли',
      columns: [
        { key: 'city', label: 'Город', type: 'TEXT', width: 10 },
        { key: 'score', label: 'Балл', type: 'NUMBER', width: 10 },
      ],
      rows: [
        ['Астана', 80],
        ['Алматы', 95],
        ['Семей', null],
      ],
      total: null,
    },
    {
      key: 'cities',
      name: 'По городам',
      columns: [
        { key: 'city', label: 'Город', type: 'TEXT', width: 10 },
        { key: 'share', label: 'Доля прошедших', type: 'PERCENT', width: 10 },
      ],
      rows: [['Алматы', 0.125]],
      total: ['Итого', 0.125],
    },
  ],
}

const get = vi.spyOn(api, 'get')
const lastQuery = () => new URLSearchParams(String(get.mock.calls.at(-1)?.[0]).split('?')[1])

function open(path = '/lms?tab=reports', allowed = true) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <TrainingReport allowed={allowed} checking={false} courses={[course]} programs={[program]} loading={false} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('TrainingReport', () => {
  beforeEach(() => {
    localStorage.clear()
    saveChoice('course', choiceOf(passed))
    get.mockReset().mockResolvedValue({ data: report })
  })

  it('shows who passed, who began and who did not, for one course', async () => {
    open()
    expect(await screen.findByText('164')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Начали, не закончили' })).not.toBeChecked()
    expect(screen.getByText('40')).toBeInTheDocument()
    expect(lastQuery().get('programId')).toBe('p1')
    expect(lastQuery().get('groups')).toBe('passed')
    expect(lastQuery().get('columns')).toBe('director,manager,city,pharmacy,id,completed')
    expect(lastQuery().has('from')).toBe(false)
  })

  it('asks again with the ticked group, column, city and period, and remembers the table', async () => {
    open()
    await screen.findByText('164')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Начали, не закончили' }))
    await userEvent.click(screen.getByRole('button', { name: 'Настроить колонки и листы' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'ФИО' }))
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Города' }), 'Астана')
    await userEvent.click(screen.getByRole('button', { name: '7 дней' }))
    await waitFor(() => expect(lastQuery().has('from')).toBe(true))
    expect(lastQuery().get('groups')).toBe('passed,started')
    expect(lastQuery().get('columns')).toContain('fio')
    expect(lastQuery().getAll('city')).toEqual(['Астана'])
    expect(loadChoice('course').groups).toEqual(['passed', 'started'])
    await userEvent.click(screen.getByRole('button', { name: 'Убрать: Астана' }))
    await waitFor(() => expect(lastQuery().has('city')).toBe(false))
  })

  it('ticks ДД, МАС and the city on the page itself and says what the letters mean', async () => {
    open()
    await screen.findByText('164')
    expect(screen.getByText(/МАС: менеджер аптечной сети/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Дивизионер (ДД)' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Город' })).toBeChecked()
    await userEvent.click(screen.getByRole('checkbox', { name: 'МАС' }))
    await waitFor(() => expect(lastQuery().get('columns')).toBe('director,city,pharmacy,id,completed'))
    // One box for one column: the full list does not repeat them.
    await userEvent.click(screen.getByRole('button', { name: 'Настроить колонки и листы' }))
    expect(screen.getAllByRole('checkbox', { name: 'МАС' })).toHaveLength(1)
    // The table for a producer names no heads.
    await userEvent.click(screen.getByRole('button', { name: /Отчёт производителю/ }))
    expect(screen.getByRole('checkbox', { name: 'Дивизионер (ДД)' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'МАС' })).not.toBeChecked()
  })

  it('starts with division heads and managers, and opens a head into the managers and the pharmacies', async () => {
    localStorage.clear()
    const row = (key: string, columns: string[], cells: (string | number | null)[][]) => ({
      key,
      name: key === 'divisions' ? 'По дивизионерам' : key === 'managers' ? 'По МАС' : 'По аптекам',
      columns: columns.map((column) => ({ key: column, label: column, type: 'TEXT' as const, width: 10 })),
      rows: cells,
      total: null,
    })
    get.mockResolvedValue({
      data: {
        ...report,
        sheets: [
          row('divisions', ['division', 'director'], [[1, 'Глава Один'], [null, 'Дивизион не указан']]),
          row('managers', ['manager', 'director'], [['Первая А. А.', 'Глава Один']]),
          row('pharmacies', ['city', 'pharmacy'], [['Алматы', 'Абая 1']]),
        ],
      },
    })
    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Открыть: Глава Один' }))
    await waitFor(() => expect(lastQuery().getAll('division')).toEqual(['1']))
    expect(lastQuery().get('sheets')).toBe('divisions,managers,people,pharmacies')
    // Only the managers of the chosen division are offered.
    const offered = within(screen.getByRole('combobox', { name: 'МАС' })).getAllByRole('option').map((o) => o.textContent)
    expect(offered).toEqual(['Все МАС', 'Первая А. А.'])
    await userEvent.click(await screen.findByRole('button', { name: 'Открыть: Первая А. А.' }))
    await waitFor(() => expect(lastQuery().getAll('manager')).toEqual(['Первая А. А.']))
    expect(await screen.findByText('Абая 1')).toBeInTheDocument()
    // Another division drops the manager who has no pharmacies there.
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Дивизионеры' }), '10')
    await userEvent.click(screen.getByRole('button', { name: 'Убрать: 1. Глава Один' }))
    await waitFor(() => expect(lastQuery().getAll('division')).toEqual(['10']))
    expect(lastQuery().has('manager')).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'Показать всю сеть' }))
    await waitFor(() => expect(lastQuery().has('division')).toBe(false))
  })

  it('narrows to the pharmacies without a division', async () => {
    localStorage.clear()
    get.mockResolvedValue({
      data: {
        ...report,
        sheets: [{ ...report.sheets[1], key: 'divisions', columns: [
          { key: 'division', label: 'Дивизион', type: 'NUMBER', width: 10 },
          { key: 'director', label: 'Дивизионер', type: 'TEXT', width: 10 },
        ], rows: [[null, 'Дивизион не указан']], total: null }],
      },
    })
    open()
    await userEvent.click(await screen.findByRole('button', { name: 'Открыть: Дивизион не указан' }))
    await waitFor(() => expect(lastQuery().getAll('division')).toEqual(['0']))
  })

  it('sorts a sheet by its heading and gives the own order back on the third click', async () => {
    open()
    const preview = await screen.findByTestId('report-preview')
    const column = () => within(preview).getAllByRole('row').slice(1).map((row) => row.firstChild?.textContent)
    const heading = within(preview).getByRole('button', { name: 'Балл' })
    await userEvent.click(heading)
    expect(column()).toEqual(['Алматы', 'Астана', 'Семей'])
    await userEvent.click(heading)
    expect(column()).toEqual(['Астана', 'Алматы', 'Семей'])
    await userEvent.click(heading)
    expect(column()).toEqual(['Астана', 'Алматы', 'Семей'])
    expect(within(preview).getByRole('columnheader', { name: 'Балл' })).toHaveAttribute('aria-sort', 'none')
    await userEvent.click(within(preview).getByRole('button', { name: /По городам/ }))
    expect(within(preview).getAllByText('12,5%')).toHaveLength(2)
  })

  it('says what is missing instead of an empty file', async () => {
    open()
    await screen.findByText('164')
    const calls = get.mock.calls.length
    await userEvent.click(screen.getByRole('checkbox', { name: 'Прошли' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Отметьте, кто попадёт в таблицу')
    expect(screen.getByRole('button', { name: 'Скачать Excel' })).toBeDisabled()
    expect(get.mock.calls.length).toBe(calls)
  })

  it('counts who uses ePharm without any course', async () => {
    get.mockResolvedValue({ data: { ...report, people: 930, counts: { visited: 210, absent: 720, learned: 205, sold: 900 } } })
    open('/lms?tab=reports&kind=usage')
    expect(await screen.findByText('210')).toBeInTheDocument()
    expect(lastQuery().get('kind')).toBe('usage')
    expect(lastQuery().has('programId')).toBe(false)
    expect(screen.queryByRole('combobox', { name: 'Курс' })).toBeNull()
  })

  it('asks nothing without the right to export', () => {
    open('/lms?tab=reports', false)
    expect(screen.getByText('Нет права на выгрузку')).toBeInTheDocument()
    expect(get).not.toHaveBeenCalled()
  })
})

describe('report options', () => {
  it('keeps a city with a comma whole and names the file by its content', () => {
    const query = reportQuery('course', 'p1', { from: '2026-12-01', to: '' }, passed, {
      ...NO_FILTERS,
      cities: ['Алматы, центр'],
    })
    expect(new URLSearchParams(query).getAll('city')).toEqual(['Алматы, центр'])
    expect(reportFilename('course', 'Петровакс: 7 решений', passed, { from: '', to: '' }, '2026-12-22')).toBe(
      'Петровакс 7 решений, прошли, на 22.12.2026.xlsx',
    )
    expect(reportFilename('course', 'Курс', producer, { from: '2026-12-01', to: '2026-12-21' }, '2026-12-22')).toBe(
      'Курс, с 01.12.2026 по 21.12.2026.xlsx',
    )
  })

  it('names the file by the only division or manager in it', () => {
    const name = (over: object) =>
      reportFilename('course', 'Курс', heads, { from: '', to: '' }, '2026-12-22', { ...NO_FILTERS, ...over })
    expect(name({ divisions: ['3'] })).toBe('Курс, дивизион 3, на 22.12.2026.xlsx')
    expect(name({ divisions: ['3'], managers: ['Первая А. А.'] })).toBe('Курс, Первая А. А., на 22.12.2026.xlsx')
    expect(name({ divisions: ['3', '4'] })).toBe('Курс, на 22.12.2026.xlsx')
    expect(name({ divisions: ['0'] })).toBe('Курс, на 22.12.2026.xlsx')
  })

  it('adds ДД and МАС to a ready table saved before, and leaves an own table alone', () => {
    const key = 'epharm.training-report.course'
    const old = { groups: ['passed'], columns: ['city', 'pharmacy', 'id', 'completed'], sheets: passed.sheets, split: false }
    localStorage.setItem(key, JSON.stringify(old))
    expect(loadChoice('course')).toEqual(choiceOf(passed))
    localStorage.setItem(key, JSON.stringify({ ...old, columns: ['city', 'pharmacy', 'fio'] }))
    expect(loadChoice('course').columns).toEqual(['city', 'pharmacy', 'fio'])
    // Unticked by hand after the change: stays unticked.
    saveChoice('course', old)
    expect(loadChoice('course').columns).toEqual(old.columns)
  })

  it('falls back to the first preset when the saved table is broken', () => {
    localStorage.setItem('epharm.training-report.course', '{"groups":["nobody"],"columns":[],"sheets":5}')
    expect(loadChoice('course').columns).toEqual(heads.columns)
    expect(problemOf(passed, { from: '2026-12-21', to: '2026-12-01' })).toBe('Начало периода позже конца')
  })
})
