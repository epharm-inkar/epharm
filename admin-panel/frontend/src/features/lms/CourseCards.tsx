import { useMemo, useState } from 'react'
import { Button, Empty } from '@/ui'
import { IconLMS } from '@/ui/icons'
import type {
  CourseDto,
  TrainingCertificateDto,
  TrainingProgramDto,
  TrainingProgramStatus,
} from '@/lib/api-types'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import { PROGRAM_STATUS_LABEL } from './training-ui'

/**
 * «Курсы» (owner, 17.12.2026: «программа = онлайн-курс»). One card per course: the program that opens it
 * to pharmacists lives inside the card, so the share of pharmacists who passed is the one big number.
 */

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const LIVE: readonly TrainingProgramStatus[] = ['published', 'scheduled', 'paused', 'review', 'draft']

interface CourseCardModel {
  course: CourseDto
  program: TrainingProgramDto | null
  assigned: number
  passed: number
  /** Began and have not finished. */
  started: number
  certificates: number
  certificatesWeek: number
}

/** Joins each course with its programs (the newest live one leads) and its certificates. */
function courseCardModels(
  courses: readonly CourseDto[],
  programs: readonly TrainingProgramDto[],
  certificates: readonly TrainingCertificateDto[],
  now: number = Date.now(),
): CourseCardModel[] {
  return courses.map((course) => {
    const linked = programs.filter(
      (program) => program.onlineCourseId === course.id && program.status !== 'archived',
    )
    const lead =
      [...linked].sort(
        (a, b) =>
          Number(b.status === 'published') - Number(a.status === 'published') ||
          b.updatedAt.localeCompare(a.updatedAt),
      )[0] ?? null
    const names = new Set(linked.map((program) => program.name))
    const issued = certificates.filter(
      (certificate) => names.has(certificate.programName) && certificate.status !== 'revoked',
    )
    return {
      course,
      program: lead,
      assigned: linked.reduce((sum, program) => sum + program.assignments, 0),
      passed: linked.reduce((sum, program) => sum + program.completedAssignments, 0),
      started: linked.reduce((sum, program) => sum + (program.startedAssignments ?? 0), 0),
      certificates: issued.length,
      certificatesWeek: issued.filter(
        (certificate) => now - new Date(certificate.issuedAt).getTime() <= WEEK_MS,
      ).length,
    }
  })
}

function share(passed: number, assigned: number): string {
  if (assigned === 0) return '—'
  const pct = (passed * 100) / assigned
  return `${pct.toLocaleString('ru-RU', { maximumFractionDigits: pct < 10 ? 1 : 0 })}%`
}

function statusChip(model: CourseCardModel): { label: string; tone: string } {
  if (model.course.status === 'draft') return { label: 'Черновик курса', tone: 'chip-ink' }
  if (!model.program) return { label: 'Не открыт фармацевтам', tone: 'chip-amber' }
  if (model.program.status === 'published') return { label: 'Идёт', tone: 'chip-green' }
  return {
    label: PROGRAM_STATUS_LABEL[model.program.status],
    tone: LIVE.includes(model.program.status) ? 'chip-ink' : 'chip-amber',
  }
}

export interface CourseCardsProps {
  courses: CourseDto[]
  programs: TrainingProgramDto[]
  certificates: TrainingCertificateDto[]
  loading: boolean
  canOpenToPharmacists: boolean
  canEditSettings: (program: TrainingProgramDto) => boolean
  canAssign: boolean
  onOpenLessons: (course: CourseDto) => void
  onOpenSettings: (program: TrainingProgramDto) => void
  onOpenToPharmacists: (course: CourseDto) => void
  onAssign: (program: TrainingProgramDto) => void
  onOpenReport: (program: TrainingProgramDto) => void
  canGiveAccess: boolean
  onGiveAccess: (program: TrainingProgramDto) => void
}

export function CourseCards({
  courses,
  programs,
  certificates,
  loading,
  canOpenToPharmacists,
  canEditSettings,
  canAssign,
  onOpenLessons,
  onOpenSettings,
  onOpenToPharmacists,
  onAssign,
  onOpenReport,
  canGiveAccess,
  onGiveAccess,
}: CourseCardsProps) {
  const [showArchive, setShowArchive] = useState(false)
  const models = useMemo(
    () => courseCardModels(courses, programs, certificates),
    [courses, programs, certificates],
  )
  const live = models.filter((model) => model.course.status !== 'archived')
  const archived = models.filter((model) => model.course.status === 'archived')
  const visible = showArchive ? archived : live

  if (loading)
    return (
      <div className="card flex min-h-[260px] items-center justify-center text-[13px] font-semibold text-ink-500">
        Загружаем курсы…
      </div>
    )
  return (
    <div className="flex flex-col gap-3">
      {visible.length === 0 ? (
        <Empty
          title={showArchive ? 'В архиве пусто' : 'Курсов пока нет'}
          body={showArchive ? '' : 'Создайте курс кнопкой «Новый курс»'}
          icon={<IconLMS size={26} />}
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="course-cards">
          {visible.map((model) => (
            <CourseCard
              key={model.course.id}
              model={model}
              canOpenToPharmacists={canOpenToPharmacists}
              canEditSettings={canEditSettings}
              canAssign={canAssign}
              onOpenLessons={onOpenLessons}
              onOpenSettings={onOpenSettings}
              onOpenToPharmacists={onOpenToPharmacists}
              onAssign={onAssign}
              onOpenReport={onOpenReport}
              canGiveAccess={canGiveAccess}
              onGiveAccess={onGiveAccess}
            />
          ))}
        </ul>
      )}
      {(archived.length > 0 || showArchive) && (
        <button
          type="button"
          className="self-start text-[13px] font-semibold text-ink-500 underline-offset-2 hover:text-ink-800 hover:underline"
          onClick={() => setShowArchive((current) => !current)}
        >
          {showArchive ? '← К действующим курсам' : `Архив · ${formatNum(archived.length)}`}
        </button>
      )}
    </div>
  )
}

function CourseCard({
  model,
  canOpenToPharmacists,
  canEditSettings,
  canAssign,
  onOpenLessons,
  onOpenSettings,
  onOpenToPharmacists,
  onAssign,
  onOpenReport,
  canGiveAccess,
  onGiveAccess,
}: { model: CourseCardModel } & Omit<
  CourseCardsProps,
  'courses' | 'programs' | 'certificates' | 'loading'
>) {
  const { course, program } = model
  const chip = statusChip(model)
  const bonus = program?.completionBonus ?? course.bonus
  const part = (count: number) =>
    model.assigned === 0 ? 0 : Math.min(100, (count * 100) / model.assigned)
  const facts = [
    `${formatNum(course.lessons)} ${lessonsWord(course.lessons)}`,
    course.durationMin > 0 ? `${formatNum(course.durationMin)} мин` : null,
    bonus > 0 ? `бонус ${formatKzt(bonus)}` : null,
  ].filter(Boolean)
  return (
    <li className="card flex flex-col gap-3 p-5" data-testid="course-card" data-course={course.id}>
      <span className={`chip ${chip.tone} self-start`}>{chip.label}</span>
      <div>
        <h3 className="text-[16px] font-extrabold leading-snug text-ink-900">
          <button
            type="button"
            className="text-left hover:text-brand-green-700"
            onClick={() => onOpenLessons(course)}
          >
            {course.title}
          </button>
        </h3>
        <p className="mt-1 text-[12.5px] text-ink-500">{facts.join(' · ')}</p>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="num text-[32px] font-extrabold leading-none text-ink-900">
          {share(model.passed, model.assigned)}
        </span>
        <span className="text-[12.5px] text-ink-500">
          {model.assigned === 0
            ? 'ещё никому не назначен'
            : `прошли · ${formatNum(model.passed)} из ${formatNum(model.assigned)}`}
        </span>
      </div>
      <div
        className="flex h-2 overflow-hidden rounded-full bg-ink-100"
        role="img"
        aria-label={`Прошли ${formatNum(model.passed)} из ${formatNum(model.assigned)}, начали и не закончили ${formatNum(model.started)}`}
      >
        <div className="h-full bg-brand-green-700" style={{ width: `${part(model.passed)}%` }} />
        <div className="h-full bg-brand-green-700/40" style={{ width: `${part(model.started)}%` }} />
      </div>
      {model.assigned > 0 && (
        <p className="text-[12.5px] text-ink-700">
          Начали, не закончили: <b className="num">{formatNum(model.started)}</b>
        </p>
      )}
      <p className="text-[12.5px] text-ink-500">
        {model.certificates > 0
          ? `Сертификатов ${formatNum(model.certificates)}${model.certificatesWeek > 0 ? ` · за неделю +${formatNum(model.certificatesWeek)}` : ''}`
          : 'Сертификатов пока нет'}
      </p>
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        <Button size="sm" variant="outline" onClick={() => onOpenLessons(course)}>
          Уроки
        </Button>
        {program && model.assigned > 0 && (
          <Button size="sm" variant="outline" onClick={() => onOpenReport(program)}>
            Отчёт
          </Button>
        )}
        {program && canEditSettings(program) && (
          <Button size="sm" variant="outline" onClick={() => onOpenSettings(program)}>
            Настройки
          </Button>
        )}
        {program && program.status === 'published' && canAssign && (
          <Button size="sm" variant="outline" onClick={() => onAssign(program)}>
            Назначить
          </Button>
        )}
        {program && canGiveAccess && (
          <Button size="sm" variant="outline" onClick={() => onGiveAccess(program)}>
            Доступ клиенту
          </Button>
        )}
        {!program && course.status !== 'archived' && canOpenToPharmacists && (
          <Button size="sm" onClick={() => onOpenToPharmacists(course)}>
            Открыть фармацевтам
          </Button>
        )}
      </div>
    </li>
  )
}

function lessonsWord(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return 'урок'
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'урока'
  return 'уроков'
}
