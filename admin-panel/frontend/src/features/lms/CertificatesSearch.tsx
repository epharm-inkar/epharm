import { useDeferredValue, useMemo, useState } from 'react'
import { Button, Empty, SearchInput, Select } from '@/ui'
import { IconDownload, IconShield } from '@/ui/icons'
import type { TrainingCertificateDto } from '@/lib/api-types'
import { formatNum } from '@/mocks/fixtures'
import { ariaSort, cycleSort, type ColumnSort, type SortDir } from '@/lib/tableSort'
import { CERTIFICATE_STATUS_LABEL, chipClass, dateOnly, dateTime } from './training-ui'

/**
 * «Сертификаты» (owner, 17.12.2026: «огромная, бесполезная таблица… без поиска, без фильтров, без пагинации»).
 * One search line finds by number, pharmacist, course or issue date (several words narrow it down);
 * the course and period filters and pages of 25 keep the table short.
 */

const CERTIFICATES_PAGE_SIZE = 25
const DAY_MS = 24 * 60 * 60 * 1000
const PERIODS = [
  { value: 'all', label: 'За всё время', days: 0 },
  { value: '7', label: 'За 7 дней', days: 7 },
  { value: '30', label: 'За 30 дней', days: 30 },
  { value: '90', label: 'За 90 дней', days: 90 },
] as const
type PeriodValue = (typeof PERIODS)[number]['value']
type SortKey = 'number' | 'pharmacist' | 'course' | 'score' | 'issued'
const FIRST: Record<SortKey, SortDir> = {
  number: 'asc',
  pharmacist: 'asc',
  course: 'asc',
  score: 'desc',
  issued: 'desc',
}
const ALL_COURSES = '__all__'

/** Everything a search word can hit: the number, the names, the issue date as people type it. */
function haystack(certificate: TrainingCertificateDto): string {
  return [
    certificate.number,
    certificate.pharmacistName,
    certificate.programName,
    dateOnly(certificate.issuedAt),
  ]
    .join(' ')
    .toLowerCase()
    .replace(/ё/g, 'е')
}

function filterCertificates(
  certificates: readonly TrainingCertificateDto[],
  { query, course, periodDays, now = Date.now() }: { query: string; course: string; periodDays: number; now?: number },
): TrainingCertificateDto[] {
  const words = query.toLowerCase().replace(/ё/g, 'е').split(/\s+/).filter(Boolean)
  return certificates.filter(
    (certificate) =>
      (course === ALL_COURSES || certificate.programName === course) &&
      (periodDays === 0 || now - new Date(certificate.issuedAt).getTime() <= periodDays * DAY_MS) &&
      (words.length === 0 || words.every((word) => haystack(certificate).includes(word))),
  )
}

function sortValue(certificate: TrainingCertificateDto, by: SortKey): string | number {
  switch (by) {
    case 'number':
      return certificate.number
    case 'pharmacist':
      return certificate.pharmacistName
    case 'course':
      return certificate.programName
    case 'score':
      return certificate.score ?? -1
    case 'issued':
      return new Date(certificate.issuedAt).getTime()
  }
}

function sortCertificates(
  rows: TrainingCertificateDto[],
  sort: ColumnSort<SortKey> | null,
): TrainingCertificateDto[] {
  if (!sort) return rows
  const sign = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const left = sortValue(a, sort.by)
    const right = sortValue(b, sort.by)
    return (
      sign *
      (typeof left === 'number' && typeof right === 'number'
        ? left - right
        : String(left).localeCompare(String(right), 'ru'))
    )
  })
}

export function CertificatesSearch({
  certificates,
  loading,
}: {
  certificates: TrainingCertificateDto[]
  loading: boolean
}) {
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [course, setCourse] = useState<string>(ALL_COURSES)
  const [period, setPeriod] = useState<PeriodValue>('all')
  const [sort, setSort] = useState<ColumnSort<SortKey> | null>(null)
  const [page, setPage] = useState(0)

  const courseOptions = useMemo(
    () => [
      { value: ALL_COURSES, label: 'Все курсы' },
      ...Array.from(new Set(certificates.map((certificate) => certificate.programName)))
        .sort((a, b) => a.localeCompare(b, 'ru'))
        .map((name) => ({ value: name, label: name })),
    ],
    [certificates],
  )
  const periodDays = PERIODS.find((item) => item.value === period)?.days ?? 0
  const rows = useMemo(
    () =>
      sortCertificates(
        filterCertificates(certificates, { query: deferredQuery, course, periodDays }),
        sort,
      ),
    [certificates, deferredQuery, course, periodDays, sort],
  )
  const pages = Math.max(1, Math.ceil(rows.length / CERTIFICATES_PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const pageRows = rows.slice(current * CERTIFICATES_PAGE_SIZE, (current + 1) * CERTIFICATES_PAGE_SIZE)
  const filtered = deferredQuery.trim() !== '' || course !== ALL_COURSES || period !== 'all'
  const lastWeek = useMemo(
    () => filterCertificates(certificates, { query: '', course: ALL_COURSES, periodDays: 7 }).length,
    [certificates],
  )

  const reset = (apply: () => void) => {
    apply()
    setPage(0)
  }
  const heading = (by: SortKey, label: string, className = '') => (
    <th scope="col" aria-sort={ariaSort(sort, by)} className={`px-3 py-2.5 first:pl-5 ${className}`}>
      <button
        type="button"
        className="inline-flex min-h-[32px] items-center gap-1 uppercase hover:text-ink-900"
        onClick={() => reset(() => setSort(cycleSort(sort, by, FIRST[by])))}
      >
        {label}
        <span aria-hidden="true">{sort?.by === by ? (sort.dir === 'asc' ? '↑' : '↓') : ''}</span>
      </button>
    </th>
  )

  if (loading)
    return (
      <div className="card flex min-h-[260px] items-center justify-center text-[13px] font-semibold text-ink-500">
        Загружаем сертификаты…
      </div>
    )
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-ink-500" data-testid="certificates-total">
        Выдано {formatNum(certificates.length)}
        {lastWeek > 0 ? ` · за неделю +${formatNum(lastWeek)}` : ''}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="min-w-0 flex-1">
          <SearchInput
            value={query}
            onChange={(value) => reset(() => setQuery(value))}
            placeholder="Номер, фармацевт, курс или дата выдачи"
            className="!h-11 w-full"
          />
        </div>
        <Select
          ariaLabel="Курс"
          value={course}
          onChange={(value) => reset(() => setCourse(value))}
          options={courseOptions}
          className="sm:w-[260px]"
        />
        <Select
          ariaLabel="Период"
          value={period}
          onChange={(value) => reset(() => setPeriod(value as PeriodValue))}
          options={PERIODS.map(({ value, label }) => ({ value, label }))}
          className="sm:w-[170px]"
        />
      </div>
      <section className="card overflow-hidden">
        {rows.length === 0 ? (
          <Empty
            title={filtered ? 'Ничего не нашлось' : 'Сертификатов пока нет'}
            body={filtered ? 'Проверьте номер или фамилию, или уберите фильтры' : ''}
            icon={<IconShield size={26} />}
            action={
              filtered ? (
                <Button
                  variant="outline"
                  onClick={() =>
                    reset(() => {
                      setQuery('')
                      setCourse(ALL_COURSES)
                      setPeriod('all')
                    })
                  }
                >
                  Сбросить поиск
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Phone: one card per certificate instead of a table that would scroll sideways. */}
            <ul className="divide-y divide-ink-100 sm:hidden" data-testid="training-certificates-list">
              {pageRows.map((certificate) => (
                <li key={certificate.id} className="flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="num text-[13px] font-bold text-ink-900">
                      {certificate.number}
                      {certificate.status !== 'valid' && (
                        <span className={`chip ${chipClass(certificate.status)} ml-2`}>
                          {CERTIFICATE_STATUS_LABEL[certificate.status] ?? certificate.status}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[14px] font-semibold text-ink-800">
                      {certificate.pharmacistName}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[12.5px] text-ink-500">
                      {certificate.programName}
                    </div>
                    <div className="num mt-0.5 text-[12.5px] text-ink-500">
                      {dateOnly(certificate.issuedAt)}
                      {certificate.score == null ? '' : ` · балл ${certificate.score}`}
                    </div>
                  </div>
                  {certificate.pdfUrl && (
                    <a
                      href={certificate.pdfUrl}
                      download
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-md text-brand-green-700 hover:bg-paper-hover"
                      aria-label={`Скачать сертификат ${certificate.number}`}
                    >
                      <IconDownload size={18} />
                    </a>
                  )}
                </li>
              ))}
            </ul>
            <div className="scrollbar-thin hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[720px] text-[13px]" data-testid="training-certificates-table">
                <thead className="hairline border-b bg-paper text-left text-[11px] font-bold text-ink-500">
                  <tr>
                    {heading('number', 'Номер')}
                    {heading('pharmacist', 'Фармацевт')}
                    {heading('course', 'Курс')}
                    {heading('score', 'Балл', 'text-right')}
                    {heading('issued', 'Выдан')}
                    <th scope="col" className="px-5 py-2.5">
                      <span className="sr-only">PDF</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {pageRows.map((certificate) => (
                    <tr key={certificate.id} className="hover:bg-paper-hover">
                      <td className="num whitespace-nowrap py-3 pl-5 pr-3 font-bold text-ink-900">
                        {certificate.number}
                        {certificate.status !== 'valid' && (
                          <span className={`chip ${chipClass(certificate.status)} ml-2`}>
                            {CERTIFICATE_STATUS_LABEL[certificate.status] ?? certificate.status}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 font-semibold text-ink-800">{certificate.pharmacistName}</td>
                      <td className="px-3 py-3 text-ink-700">{certificate.programName}</td>
                      <td className="num px-3 py-3 text-right">
                        {certificate.score == null ? '—' : certificate.score}
                      </td>
                      <td className="num whitespace-nowrap px-3 py-3 text-ink-600">
                        {dateTime(certificate.issuedAt)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {certificate.pdfUrl && (
                          <a
                            href={certificate.pdfUrl}
                            download
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-brand-green-700 hover:bg-paper-hover"
                            aria-label={`Скачать сертификат ${certificate.number}`}
                            title="Скачать PDF"
                          >
                            <IconDownload size={17} />
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="hairline flex flex-wrap items-center gap-2 border-t px-5 py-3 text-[13px] text-ink-500">
              <span data-testid="certificates-range">
                {formatNum(current * CERTIFICATES_PAGE_SIZE + 1)}–
                {formatNum(current * CERTIFICATES_PAGE_SIZE + pageRows.length)} из {formatNum(rows.length)}
              </span>
              {pages > 1 && (
                <span className="ml-auto flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label="Предыдущая страница"
                    disabled={current === 0}
                    onClick={() => setPage(current - 1)}
                  >
                    ←
                  </Button>
                  <span className="num">
                    {current + 1} из {pages}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label="Следующая страница"
                    disabled={current >= pages - 1}
                    onClick={() => setPage(current + 1)}
                  >
                    →
                  </Button>
                </span>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
