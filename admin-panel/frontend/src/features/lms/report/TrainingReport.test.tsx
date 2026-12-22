import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import type { CourseDto, TrainingProgramDto, TrainingReportDto } from '@/lib/api-types'
import { api } from '@/lib/api'
import { TrainingReport } from './TrainingReport'
import { PRESETS, loadChoice, problemOf, reportFilename, reportQuery } from './reportOptions'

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
    get.mockReset().mockResolvedValue({ data: report })
  })

  it('shows who passed, who began and who did not, for one course', async () => {
    open()
    expect(await screen.findByText('164')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Начали, не закончили' })).not.toBeChecked()
    expect(screen.getByText('40')).toBeInTheDocument()
    expect(lastQuery().get('programId')).toBe('p1')
    expect(lastQuery().get('groups')).toBe('passed')
    expect(lastQuery().get('columns')).toBe('city,pharmacy,id,completed')
    expect(lastQuery().has('from')).toBe(false)
  })

  it('asks again with the ticked group, column, city and period, and remembers the table', async () => {
    open()
    await screen.findByText('164')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Начали, не закончили' }))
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
  const [passed, producer] = PRESETS.course
  it('keeps a city with a comma whole and names the file by its content', () => {
    const query = reportQuery('course', 'p1', { from: '2026-12-01', to: '' }, passed, ['Алматы, центр'], [])
    expect(new URLSearchParams(query).getAll('city')).toEqual(['Алматы, центр'])
    expect(reportFilename('course', 'Петровакс: 7 решений', passed, { from: '', to: '' }, '2026-12-22')).toBe(
      'Петровакс 7 решений, прошли, на 22.12.2026.xlsx',
    )
    expect(reportFilename('course', 'Курс', producer, { from: '2026-12-01', to: '2026-12-21' }, '2026-12-22')).toBe(
      'Курс, с 01.12.2026 по 21.12.2026.xlsx',
    )
  })

  it('falls back to the first preset when the saved table is broken', () => {
    localStorage.setItem('epharm.training-report.course', '{"groups":["nobody"],"columns":[],"sheets":5}')
    expect(loadChoice('course').columns).toEqual(passed.columns)
    expect(problemOf(passed, { from: '2026-12-21', to: '2026-12-01' })).toBe('Начало периода позже конца')
  })
})
