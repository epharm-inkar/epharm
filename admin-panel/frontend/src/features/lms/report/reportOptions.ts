// «Отчёты» of the training section (INK-705): what an admin can put into the table. The server knows the same keys
// (PeopleReport.kt) and makes the same sheets for the preview and for the file.

export type ReportKind = 'course' | 'usage'

interface Option {
  key: string
  label: string
}

export interface ReportChoice {
  groups: string[]
  columns: string[]
  sheets: string[]
  /** Every group on its own sheet. */
  split: boolean
}

export interface ReportPreset extends ReportChoice {
  id: string
  label: string
  hint: string
}

export interface ReportPeriod {
  /** YYYY-MM-DD or empty: no limit. */
  from: string
  to: string
}

/** Whom the report is narrowed to; an empty list means everybody. */
export interface ReportFilters {
  /** Numbers of the divisions as text; «0»: pharmacies without a division. */
  divisions: string[]
  /** Network managers (МАС). */
  managers: string[]
  cities: string[]
  networks: string[]
}

export const NO_FILTERS: ReportFilters = { divisions: [], managers: [], cities: [], networks: [] }

/** Who answers for the pharmacy and where it stands: ticked on the page itself, not behind «Настроить» (INK-992). */
export const HEAD_COLUMNS: Option[] = [
  { key: 'division', label: 'Дивизион' },
  { key: 'director', label: 'Дивизионер (ДД)' },
  { key: 'manager', label: 'МАС' },
  { key: 'city', label: 'Город' },
]

const PERSON: Option[] = [
  ...HEAD_COLUMNS,
  { key: 'pharmacy', label: 'Аптека' },
  { key: 'network', label: 'Юрлицо' },
  { key: 'fio', label: 'ФИО' },
  { key: 'id', label: 'ID фармацевта' },
  { key: 'status', label: 'Статус' },
]

export const GROUPS: Record<ReportKind, Option[]> = {
  course: [
    { key: 'passed', label: 'Прошли' },
    { key: 'started', label: 'Начали, не закончили' },
    { key: 'not_started', label: 'Не начинали' },
  ],
  usage: [
    { key: 'visited', label: 'Заходили в кабинет' },
    { key: 'absent', label: 'Не заходили' },
  ],
}

export const COLUMNS: Record<ReportKind, Option[]> = {
  course: [
    ...PERSON,
    { key: 'progress', label: 'Прогресс, %' },
    { key: 'lessons', label: 'Уроков пройдено' },
    { key: 'lessonsTotal', label: 'Уроков в курсе' },
    { key: 'started', label: 'Когда начал' },
    { key: 'last', label: 'Последнее занятие' },
    { key: 'completed', label: 'Когда прошёл' },
    { key: 'score', label: 'Балл' },
    { key: 'due', label: 'Срок' },
    { key: 'certificate', label: 'Номер сертификата' },
    { key: 'certificateLink', label: 'Ссылка на сертификат' },
  ],
  usage: [
    ...PERSON,
    { key: 'visitDays', label: 'Дней с заходами' },
    { key: 'lastVisit', label: 'Последний заход' },
    { key: 'coursesStarted', label: 'Курсов начал' },
    { key: 'coursesPassed', label: 'Курсов прошёл' },
    { key: 'saleDays', label: 'Дней с продажами' },
  ],
}

export const SHEETS: Option[] = [
  { key: 'summary', label: 'Сводка' },
  { key: 'divisions', label: 'По дивизионерам' },
  { key: 'managers', label: 'По МАС' },
  { key: 'people', label: 'Список фармацевтов' },
  { key: 'pharmacies', label: 'По аптекам' },
  { key: 'cities', label: 'По городам' },
  { key: 'networks', label: 'По юрлицам' },
]

/** The tables that were made by hand before: a click fills the boxes, then anything can be changed. */
export const PRESETS: Record<ReportKind, ReportPreset[]> = {
  course: [
    {
      id: 'heads',
      label: 'По дивизионерам и МАС',
      hint: 'У кого сколько прошли, до каждой аптеки и фармацевта',
      groups: ['passed', 'started', 'not_started'],
      columns: ['division', 'director', 'manager', 'city', 'pharmacy', 'fio', 'status', 'completed'],
      sheets: ['divisions', 'managers', 'people', 'pharmacies'],
      split: false,
    },
    {
      id: 'passed',
      label: 'Кто прошёл: город и аптека',
      hint: 'Только прошедшие, без ФИО фармацевтов',
      groups: ['passed'],
      columns: ['director', 'manager', 'city', 'pharmacy', 'id', 'completed'],
      sheets: ['people', 'pharmacies', 'cities'],
      split: false,
    },
    {
      id: 'producer',
      label: 'Отчёт производителю',
      hint: 'Сводка, баллы и сертификаты, без ФИО, ДД и МАС',
      groups: ['passed', 'started', 'not_started'],
      columns: ['city', 'pharmacy', 'network', 'id', 'status', 'completed', 'score', 'certificate', 'certificateLink'],
      sheets: ['summary', 'people', 'pharmacies', 'cities', 'networks'],
      split: true,
    },
    {
      id: 'remind',
      label: 'Кому напомнить',
      hint: 'Не начали или не закончили, с ФИО',
      groups: ['started', 'not_started'],
      columns: ['director', 'manager', 'city', 'pharmacy', 'fio', 'status', 'progress', 'last', 'due'],
      sheets: ['people', 'pharmacies'],
      split: true,
    },
  ],
  usage: [
    {
      id: 'heads',
      label: 'По дивизионерам и МАС',
      hint: 'У кого сколько заходят, до каждой аптеки и фармацевта',
      groups: ['visited', 'absent'],
      columns: ['division', 'director', 'manager', 'city', 'pharmacy', 'fio', 'status', 'lastVisit'],
      sheets: ['divisions', 'managers', 'people', 'pharmacies'],
      split: false,
    },
    {
      id: 'visited',
      label: 'Кто пользуется',
      hint: 'Заходили в кабинет за период',
      groups: ['visited'],
      columns: ['director', 'manager', 'city', 'pharmacy', 'fio', 'visitDays', 'lastVisit', 'coursesPassed'],
      sheets: ['people', 'pharmacies', 'cities'],
      split: false,
    },
    {
      id: 'absent',
      label: 'Кто ещё не заходил',
      hint: 'С продажами на кассе, чтобы видеть, кто работает',
      groups: ['absent'],
      columns: ['director', 'manager', 'city', 'pharmacy', 'fio', 'saleDays'],
      sheets: ['people', 'pharmacies'],
      split: false,
    },
  ],
}

const storageKey = (kind: ReportKind) => `epharm.training-report.${kind}`

export const choiceOf = ({ groups, columns, sheets, split }: ReportChoice): ReportChoice => ({ groups, columns, sheets, split })

const known = (value: unknown, options: Option[]): string[] | null =>
  Array.isArray(value) ? options.map((o) => o.key).filter((key) => value.includes(key)) : null

/** Tables saved since the ready ones name the heads; an older save has no version. */
const SAVED_VERSION = 2

/** A ready table saved before INK-992 had no ДД and МАС: it opens as it is now. Own tables stay as they were made. */
function upgraded(kind: ReportKind, saved: ReportChoice): ReportChoice {
  const preset = PRESETS[kind].find(
    (p) =>
      p.columns.includes('manager') &&
      same(p.columns.filter((key) => key !== 'director' && key !== 'manager'), saved.columns) &&
      same(p.groups, saved.groups) &&
      same(p.sheets, saved.sheets),
  )
  return preset ? { ...saved, columns: preset.columns } : saved
}

/** The table the admin put together last time on this computer; anything unreadable falls back to the first preset. */
export function loadChoice(kind: ReportKind): ReportChoice {
  const fallback = choiceOf(PRESETS[kind][0])
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(kind)) ?? 'null') as (Partial<ReportChoice> & { v?: number }) | null
    const groups = known(saved?.groups, GROUPS[kind])
    const columns = known(saved?.columns, COLUMNS[kind])
    const sheets = known(saved?.sheets, SHEETS)
    if (!groups?.length || !columns?.length || !sheets?.length) return fallback
    const choice = { groups, columns, sheets, split: saved?.split === true }
    return saved?.v === SAVED_VERSION ? choice : upgraded(kind, choice)
  } catch {
    return fallback
  }
}

export function saveChoice(kind: ReportKind, choice: ReportChoice): void {
  try {
    localStorage.setItem(storageKey(kind), JSON.stringify({ ...choice, v: SAVED_VERSION }))
  } catch {
    // A full or closed storage only means the boxes start from the preset next time.
  }
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((key) => b.includes(key))

export const matchingPreset = (kind: ReportKind, choice: ReportChoice): string | null =>
  PRESETS[kind].find(
    (p) =>
      same(p.groups, choice.groups) &&
      same(p.columns, choice.columns) &&
      same(p.sheets, choice.sheets) &&
      (p.split === choice.split || p.groups.length < 2),
  )?.id ?? null

/** Why the table cannot be made yet, in the admin's words. */
export function problemOf(choice: ReportChoice, period: ReportPeriod): string | undefined {
  if (!choice.groups.length) return 'Отметьте, кто попадёт в таблицу'
  if (!choice.sheets.length) return 'Отметьте хотя бы один лист'
  if (choice.sheets.includes('people') && !choice.columns.length) return 'Отметьте хотя бы одну колонку'
  if (period.from && period.to && period.from > period.to) return 'Начало периода позже конца'
  return undefined
}

/** Names of cities, managers and legal entities may hold a comma, so they are repeated, not joined. */
export function reportQuery(
  kind: ReportKind,
  programId: string,
  period: ReportPeriod,
  choice: ReportChoice,
  filters: ReportFilters = NO_FILTERS,
): string {
  const params = new URLSearchParams({ kind })
  if (kind === 'course') params.set('programId', programId)
  if (period.from) params.set('from', period.from)
  if (period.to) params.set('to', period.to)
  params.set('groups', choice.groups.join(','))
  params.set('columns', choice.columns.join(','))
  params.set('sheets', choice.sheets.join(','))
  if (choice.split) params.set('split', 'true')
  filters.divisions.forEach((division) => params.append('division', division))
  filters.managers.forEach((manager) => params.append('manager', manager))
  filters.cities.forEach((city) => params.append('city', city))
  filters.networks.forEach((network) => params.append('network', network))
  return params.toString()
}

const ruDay = (day: string) => day.split('-').reverse().join('.')

/** «Петровакс 7 решений, прошли, дивизион 3, на 22.12.2026.xlsx»: the file says what is in it. */
export function reportFilename(
  kind: ReportKind,
  title: string,
  choice: ReportChoice,
  period: ReportPeriod,
  today: string,
  filters: ReportFilters = NO_FILTERS,
): string {
  // A file for one head or one manager is sent to them: it carries their name. Several do not fit into a name.
  const division = filters.divisions.length === 1 && filters.divisions[0] !== '0' ? `дивизион ${filters.divisions[0]}` : ''
  const manager = filters.managers.length === 1 ? filters.managers[0] : ''
  const what = GROUPS[kind].filter((group) => choice.groups.includes(group.key))
  const who = what.length === GROUPS[kind].length ? '' : what.map((group) => group.label.toLowerCase()).join(' и ')
  const when =
    period.from || period.to
      ? [period.from && `с ${ruDay(period.from)}`, period.to && `по ${ruDay(period.to)}`].filter(Boolean).join(' ')
      : `на ${ruDay(today)}`
  const name = [kind === 'course' ? title : 'ePharm', who, manager || division, when].filter(Boolean).join(', ')
  return `${name.replace(/[\\/:*?"<>|\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150)}.xlsx`
}
