// «Отчёты» (INK-705, 22.12.2026). Dana: «кто прошёл, город и аптека», «сколько фармацевтов пользуется ePharm», with a
// period and Excel. The owner: one course, not all of them, and the admin puts the table together herself.
// 23.12.2026 (INK-741): by division head and by network manager (МАС); the filters stand on top, the table right under
// the ready-made choices, and the boxes for columns and sheets open on request.
// 31.12.2026 (INK-992): ДД, МАС and the city are ticked right on the page, and the abbreviations are spelled out.

import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, Empty, Input, Select } from '@/ui'
import { IconLMS } from '@/ui/icons'
import type { CourseDto, TrainingProgramDto } from '@/lib/api-types'
import { describeError } from '@/lib/describeError'
import { useTrainingReport } from '@/lib/queries/lms'
import { formatNum } from '@/mocks/fixtures'
import ReportDownloadButton from '@/features/reports/ReportDownloadButton'
import { CoverageChart, COVERAGE_ACCENT } from '@/features/pharmacists/CoverageChart'
import { addDays, almatyToday } from '@/features/dashboard/analyticsPeriod'
import { ReportPreview, type HeadKind } from './ReportPreview'
import {
  COLUMNS,
  GROUPS,
  HEAD_COLUMNS,
  NO_FILTERS,
  PRESETS,
  SHEETS,
  choiceOf,
  loadChoice,
  matchingPreset,
  problemOf,
  reportFilename,
  reportQuery,
  saveChoice,
  type ReportChoice,
  type ReportFilters,
  type ReportKind,
  type ReportPeriod,
} from './reportOptions'

const DAY = /^\d{4}-\d{2}-\d{2}$/
const dayOf = (value: string | null) => (value && DAY.test(value) ? value : '')

const periodPresets = (today: string): { label: string; period: ReportPeriod }[] => [
  { label: 'Всё время', period: { from: '', to: '' } },
  { label: '7 дней', period: { from: addDays(today, -6), to: today } },
  { label: '30 дней', period: { from: addDays(today, -29), to: today } },
  { label: 'Этот месяц', period: { from: `${today.slice(0, 8)}01`, to: today } },
]

const toggled = (list: string[], key: string) =>
  list.includes(key) ? list.filter((item) => item !== key) : [...list, key]

const pill = (active: boolean) =>
  `h-9 shrink-0 whitespace-nowrap rounded-md border px-3 text-[13px] font-bold transition-colors ${
    active
      ? 'border-ink-900 bg-ink-900 text-white'
      : 'hairline bg-paper-card text-ink-700 hover:bg-paper-hover'
  }`

/** A course is reported by the program that opens it; a course nobody got has nothing to report. */
function courseOptions(courses: CourseDto[], programs: TrainingProgramDto[]) {
  return programs
    .filter((program) => program.assignments > 0)
    .map((program) => {
      const course = courses.find((item) => item.id === program.onlineCourseId)
      const old = program.status === 'archived' || course?.status === 'archived'
      return {
        value: program.id,
        label: `${course?.title ?? program.name}${old ? ' (архив)' : ''}`,
        old,
      }
    })
    .sort((a, b) => Number(a.old) - Number(b.old))
}

export function TrainingReport({
  allowed,
  checking,
  courses,
  programs,
  loading,
}: {
  allowed: boolean
  /** The rights are still being read: «нет права» would be a lie for a second. */
  checking: boolean
  courses: CourseDto[]
  programs: TrainingProgramDto[]
  loading: boolean
}) {
  const [params, setParams] = useSearchParams()
  const today = almatyToday()
  const kind: ReportKind = params.get('kind') === 'usage' ? 'usage' : 'course'
  const options = courseOptions(courses, programs)
  const asked = params.get('program')
  const programId = options.some((option) => option.value === asked)
    ? asked!
    : (options[0]?.value ?? '')
  const period: ReportPeriod = { from: dayOf(params.get('from')), to: dayOf(params.get('to')) }
  const [choices, setChoices] = useState(() => ({
    course: loadChoice('course'),
    usage: loadChoice('usage'),
  }))
  const [filters, setFilters] = useState<ReportFilters>(NO_FILTERS)
  const [tuning, setTuning] = useState(false)
  const choice = choices[kind]

  const address = (next: Record<string, string>) =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        for (const [key, value] of Object.entries(next)) {
          if (value) updated.set(key, value)
          else updated.delete(key)
        }
        return updated
      },
      { replace: true },
    )
  const choose = (next: ReportChoice) => {
    setChoices((current) => ({ ...current, [kind]: next }))
    saveChoice(kind, next)
  }

  const problem = problemOf(choice, period)
  const query = reportQuery(kind, programId, period, choice, filters)
  const ready = allowed && !problem && (kind === 'usage' || !!programId)
  const report = useTrainingReport(query, ready, kind === 'course' ? programId : 'usage')
  const data = report.data

  if (loading || checking)
    return (
      <div className="card p-8 text-center text-[13px] font-semibold text-ink-500">
        Загружаем отчёты…
      </div>
    )
  if (!allowed)
    return (
      <Empty
        title="Нет права на выгрузку"
        body="Его даёт системный администратор в «Настройках»"
        icon={<IconLMS size={26} />}
      />
    )

  // The managers offered are those of the chosen divisions, and a manager of another division is dropped with them.
  const managersOf = (divisions: string[]) =>
    (data?.managers ?? []).filter(
      (m) => !divisions.length || m.divisions.some((n) => divisions.includes(String(n))),
    )
  const chooseDivisions = (divisions: string[]) => {
    const names = managersOf(divisions).map((m) => m.name)
    setFilters({
      ...filters,
      divisions,
      managers: filters.managers.filter((name) => names.includes(name)),
    })
  }
  const openHead = (head: HeadKind, value: string) =>
    head === 'divisions' ? chooseDivisions([value]) : setFilters({ ...filters, managers: [value] })
  const narrowed = Object.values(filters).some((list) => list.length > 0)

  const title = options.find((option) => option.value === programId)?.label ?? ''
  const base = data?.people ?? 0
  return (
    <div className="flex flex-col gap-4">
      <section className="card flex flex-col gap-3 p-3 sm:p-5" aria-label="О чём отчёт">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Отчёт">
            <button
              type="button"
              aria-pressed={kind === 'course'}
              className={pill(kind === 'course')}
              onClick={() => address({ kind: '' })}
            >
              По курсу
            </button>
            <button
              type="button"
              aria-pressed={kind === 'usage'}
              className={pill(kind === 'usage')}
              onClick={() => address({ kind: 'usage' })}
            >
              Кто пользуется ePharm
            </button>
          </div>
          {kind === 'course' && options.length > 0 && (
            <Select
              ariaLabel="Курс"
              className="w-full lg:w-auto lg:max-w-2xl lg:flex-1"
              value={programId}
              options={options}
              onChange={(program) => address({ program })}
            />
          )}
        </div>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Период">
            {periodPresets(today).map((preset) => {
              const active = preset.period.from === period.from && preset.period.to === period.to
              return (
                <button
                  key={preset.label}
                  type="button"
                  aria-pressed={active}
                  className={pill(active)}
                  onClick={() => address({ ...preset.period })}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
          <div className="flex items-end gap-2">
            {(['from', 'to'] as const).map((end) => (
              <label
                key={end}
                className="flex flex-col gap-1 text-[11px] font-semibold text-ink-500"
              >
                {end === 'from' ? 'С' : 'По'}
                <Input
                  type="date"
                  value={period[end]}
                  max={today}
                  onChange={(e) => address({ [end]: e.target.value })}
                />
              </label>
            ))}
          </div>
        </div>
        <div
          className="grid grid-cols-2 gap-3 xl:grid-cols-4"
          role="group"
          aria-label="Кого показать"
        >
          <Narrow
            label="Дивизионеры"
            all="Все"
            options={(data?.divisions ?? []).map((d) => ({
              value: String(d.number),
              label: d.number ? `${d.number}. ${d.director}` : d.director,
            }))}
            chosen={filters.divisions}
            onChange={chooseDivisions}
          />
          <Narrow
            label="МАС"
            all="Все МАС"
            options={asOptions(managersOf(filters.divisions).map((m) => m.name))}
            chosen={filters.managers}
            onChange={(managers) => setFilters({ ...filters, managers })}
          />
          <Narrow
            label="Города"
            all="Все города"
            options={asOptions(data?.cities ?? [])}
            chosen={filters.cities}
            onChange={(cities) => setFilters({ ...filters, cities })}
          />
          <Narrow
            label="Юрлица"
            all="Все юрлица"
            options={asOptions(data?.networks ?? [])}
            chosen={filters.networks}
            onChange={(networks) => setFilters({ ...filters, networks })}
          />
        </div>
      </section>

      {kind === 'course' && !programId ? (
        <Empty
          title="Курсы ещё никому не назначены"
          body="Назначьте курс фармацевтам, и здесь появится отчёт"
          icon={<IconLMS size={26} />}
        />
      ) : (
        <>
          <section aria-label="Кто попадёт в таблицу" className="flex flex-col gap-2">
            <p className="text-[13px] text-ink-500">
              {data ? (
                <>
                  <b className="num text-ink-900">{formatNum(base)}</b>{' '}
                  {kind === 'course' ? 'фармацевтам назначен курс' : 'фармацевтов в ePharm'}.
                  Отметьте, кто нужен в таблице
                </>
              ) : (
                'Отметьте, кто нужен в таблице'
              )}
            </p>
            <div
              className={`grid gap-3 ${kind === 'course' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}
            >
              {GROUPS[kind].map((group) => (
                <GroupTile
                  key={group.key}
                  label={group.label}
                  count={data?.counts[group.key]}
                  base={base}
                  checked={choice.groups.includes(group.key)}
                  onToggle={() => choose({ ...choice, groups: toggled(choice.groups, group.key) })}
                />
              ))}
            </div>
            {data && (
              <Notes
                kind={kind}
                period={period}
                outside={data.outsidePeriod}
                excluded={data.excluded}
                counts={data.counts}
              />
            )}
          </section>

          <section className="card flex flex-col gap-3 p-3 sm:p-5" aria-label="Таблица">
            <h3 className="text-[15px] font-bold text-ink-900">Какая таблица нужна</h3>
            <div
              className={`grid gap-2 sm:grid-cols-2 ${kind === 'course' ? 'xl:grid-cols-4' : 'xl:grid-cols-3'}`}
              role="group"
              aria-label="Готовые таблицы"
            >
              {PRESETS[kind].map((preset) => {
                const active = matchingPreset(kind, choice) === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => choose(choiceOf(preset))}
                    className={`rounded-md border px-3 py-2 text-left transition-colors ${
                      active
                        ? 'border-ink-900 bg-paper-hover'
                        : 'hairline bg-paper-card hover:bg-paper-hover'
                    }`}
                  >
                    <span className="block text-[13px] font-bold text-ink-900">{preset.label}</span>
                    <span className="block text-[12px] text-ink-500">{preset.hint}</span>
                  </button>
                )
              })}
            </div>
            <CheckGroup
              legend="Кто отвечает за аптеку и где она"
              options={HEAD_COLUMNS}
              chosen={choice.columns}
              onToggle={(key) => choose({ ...choice, columns: toggled(choice.columns, key) })}
            >
              <p className="text-[12.5px] text-ink-500">
                ДД: дивизионный директор, он же дивизионер. МАС: менеджер аптечной сети. Отмеченное
                стоит у каждого фармацевта и в листе «По аптекам»
              </p>
            </CheckGroup>
            {tuning && (
              <div id="report-tuning" className="flex flex-col gap-4">
                <CheckGroup
                  legend="Остальные колонки списка"
                  options={COLUMNS[kind].filter((column) => !HEAD_COLUMNS.includes(column))}
                  chosen={choice.columns}
                  onToggle={(key) => choose({ ...choice, columns: toggled(choice.columns, key) })}
                />
                <CheckGroup
                  legend="Листы в файле"
                  options={SHEETS}
                  chosen={choice.sheets}
                  onToggle={(key) => choose({ ...choice, sheets: toggled(choice.sheets, key) })}
                >
                  {choice.groups.length > 1 && choice.sheets.includes('people') && (
                    <Check
                      label="Каждую группу на свой лист"
                      checked={choice.split}
                      onToggle={() => choose({ ...choice, split: !choice.split })}
                    />
                  )}
                </CheckGroup>
              </div>
            )}
            {problem && (
              <p role="alert" className="text-[13px] font-semibold text-accent-danger">
                {problem}
              </p>
            )}
            <div className="flex flex-wrap items-start gap-2">
              <ReportDownloadButton
                primary
                allowed={ready}
                path={`/api/admin/training/exports/report.xlsx?${query}`}
                params={{}}
                filename={reportFilename(kind, title, choice, period, today, filters)}
                label="Скачать Excel"
                invalid={problem}
              />
              <Button
                variant="outline"
                aria-expanded={tuning}
                aria-controls="report-tuning"
                onClick={() => setTuning(!tuning)}
              >
                {tuning ? 'Свернуть настройку' : 'Настроить колонки и листы'}
              </Button>
              {narrowed && (
                <Button variant="outline" onClick={() => setFilters(NO_FILTERS)}>
                  Показать всю сеть
                </Button>
              )}
            </div>
          </section>

          {report.isError ? (
            <Empty
              title="Не удалось собрать отчёт"
              body={describeError(report.error)}
              icon={<IconLMS size={26} />}
              action={<Button onClick={() => report.refetch()}>Повторить</Button>}
            />
          ) : data && !problem ? (
            <div
              className={report.isPlaceholderData ? 'opacity-60' : ''}
              aria-busy={report.isPlaceholderData}
            >
              <ReportPreview sheets={data.sheets} onOpen={openHead} />
            </div>
          ) : (
            !problem && (
              <div className="card p-8 text-center text-[13px] font-semibold text-ink-500">
                Собираем таблицу…
              </div>
            )
          )}

          {data && data.daily.length >= 2 && (
            <section className="card min-w-0 p-3 sm:p-5">
              <h3 className="mb-3 text-[15px] font-bold text-ink-900">
                {kind === 'course' ? 'Сколько прошли по дням' : 'Сколько заходили по дням'}
              </h3>
              <CoverageChart
                title={kind === 'course' ? 'Сколько прошли по дням' : 'Сколько заходили по дням'}
                points={data.daily.map((day) => ({
                  date: day.date,
                  values: { people: day.people },
                }))}
                series={[
                  {
                    key: 'people',
                    label: kind === 'course' ? 'прошли' : 'заходили',
                    color: COVERAGE_ACCENT,
                  },
                ]}
              />
            </section>
          )}
        </>
      )}
    </div>
  )
}

function GroupTile({
  label,
  count,
  base,
  checked,
  onToggle,
}: {
  label: string
  count: number | undefined
  base: number
  checked: boolean
  onToggle: () => void
}) {
  const part = count !== undefined && base > 0 ? (count * 100) / base : 0
  return (
    <label
      className={`card flex cursor-pointer items-start gap-3 p-4 ${checked ? 'ring-2 ring-inset ring-ink-900' : ''}`}
      data-testid="report-group"
    >
      <input
        type="checkbox"
        className="mt-1 h-4 w-4 flex-none"
        checked={checked}
        onChange={onToggle}
        aria-label={label}
      />
      <span className="min-w-0">
        <span className="block text-[12.5px] font-semibold text-ink-500">{label}</span>
        <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className="num text-[26px] font-bold leading-none text-ink-900">
            {count === undefined ? '…' : formatNum(count)}
          </span>
          {count !== undefined && base > 0 && (
            <span className="text-[13px] font-semibold text-ink-500">
              {part.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%
            </span>
          )}
        </span>
      </span>
    </label>
  )
}

function Notes({
  kind,
  period,
  outside,
  excluded,
  counts,
}: {
  kind: ReportKind
  period: ReportPeriod
  outside: number
  excluded: number
  counts: Record<string, number>
}) {
  const limited = !!(period.from || period.to)
  const lines =
    kind === 'course'
      ? [
          limited &&
            `Прошли и начали считаем за выбранные дни${outside > 0 ? `, ещё ${formatNum(outside)} прошли или начали в другие дни` : ''}`,
          limited && 'Не начинали считаем на сейчас',
        ]
      : [
          `Учились в кабинете: ${formatNum(counts.learned ?? 0)}. Пробивали чеки на кассе с ePharm: ${formatNum(counts.sold ?? 0)}`,
          'Заход: вход в кабинет, открытая страница или урок. Открытые страницы записываем с 22.12.2026, раньше только входы и уроки',
        ]
  const all = [
    ...lines,
    excluded > 0 && `Не считаем тестовые учётки и фармацевтов без аптеки: ${formatNum(excluded)}`,
  ].filter(Boolean)
  if (!all.length) return null
  return <p className="text-[12.5px] text-ink-500">{all.join('. ')}</p>
}

function Check({
  label,
  checked,
  onToggle,
}: {
  label: string
  checked: boolean
  onToggle: () => void
}) {
  return (
    <label className="flex min-h-8 cursor-pointer items-center gap-2 text-[13px] text-ink-900">
      <input type="checkbox" className="h-4 w-4 flex-none" checked={checked} onChange={onToggle} />
      {label}
    </label>
  )
}

function CheckGroup({
  legend,
  options,
  chosen,
  onToggle,
  children,
}: {
  legend: string
  options: { key: string; label: string }[]
  chosen: string[]
  onToggle: (key: string) => void
  children?: ReactNode
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-[12.5px] font-bold text-ink-700">{legend}</legend>
      <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {options.map((option) => (
          <Check
            key={option.key}
            label={option.label}
            checked={chosen.includes(option.key)}
            onToggle={() => onToggle(option.key)}
          />
        ))}
      </div>
      {children}
    </fieldset>
  )
}

const asOptions = (names: string[]) => names.map((name) => ({ value: name, label: name }))

/** Nothing chosen means everybody; every chosen name stays visible and goes away by a click. */
function Narrow({
  label,
  all,
  options,
  chosen,
  onChange,
}: {
  label: string
  all: string
  options: { value: string; label: string }[]
  chosen: string[]
  onChange: (next: string[]) => void
}) {
  const left = options.filter((option) => !chosen.includes(option.value))
  const nameOf = (value: string) => options.find((option) => option.value === value)?.label ?? value
  return (
    <div className="min-w-0">
      <span className="mb-1 block text-[12.5px] font-bold text-ink-700">{label}</span>
      <Select
        ariaLabel={label}
        value="*"
        options={[{ value: '*', label: chosen.length ? 'Добавить ещё' : all }, ...left]}
        onChange={(value) => value !== '*' && onChange([...chosen, value])}
      />
      {chosen.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {chosen.map((name) => (
            <button
              key={name}
              type="button"
              className="chip chip-ink min-h-8"
              aria-label={`Убрать: ${nameOf(name)}`}
              onClick={() => onChange(chosen.filter((item) => item !== name))}
            >
              {nameOf(name)} ×
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
