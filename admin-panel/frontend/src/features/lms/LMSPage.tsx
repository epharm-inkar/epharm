import { useDeferredValue, useMemo, useState } from 'react'
import { Copy, Eye, QrCode } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Button,
  Empty,
  Field,
  HelpTip,
  Input,
  IconButton,
  Metric,
  Modal,
  PageHeader,
  ProgressBar,
  SearchInput,
  Select,
  TableScroll,
  useToast,
} from '@/ui'
import {
  IconCheck,
  IconArchive,
  IconDownload,
  IconDuplicate,
  IconEdit,
  IconLMS,
  IconPlayCircle,
  IconPlus,
  IconUsers,
  IconUpload,
} from '@/ui/icons'
import type {
  CourseDto,
  CourseStatus,
  OfflineEventDto,
  TrainingAssignmentDto,
  TrainingAssignmentStageDto,
  TrainingAssignmentStatus,
  TrainingCapabilitiesDto,
  TrainingDashboardDto,
  TrainingFormat,
  TrainingProgramDto,
  TrainingProgramStatus,
} from '@/lib/api-types'
import {
  downloadTrainingAssignments,
  useCourses,
  useCreateCourse,
  useImportCoursePackage,
  usePreviewCoursePackage,
  type CoursePackagePreview,
  useDeleteCourse,
  useOfflineEvents,
  useTrainingAssignmentPage,
  useTrainingAssignments,
  useTrainingCertificates,
  useTrainingDashboard,
  useTrainingPrograms,
  useTrainingPharmacists,
  useUpdateTrainingProgram,
} from '@/lib/queries/lms'
import { describeError } from '@/lib/describeError'
import { formatKzt, formatNum } from '@/mocks/fixtures'
import {
  canAccessSection,
  isTrainingReadOnlyRole,
  isTrainingWorkspaceRole,
} from '@/app/accessPolicy'
import { TrainingTabs } from './TrainingTabs'
import { useUiStore } from '@/app/store'
import { useAdministrativeCapabilities } from '@/app/useAdministrativeCapabilities'
import ReportDownloadButton from '@/features/reports/ReportDownloadButton'
import TrainingLearningExport from './TrainingLearningExport'
import TrainingProgressExport from './TrainingProgressExport'
import { trainingAllowed, type TrainingActions } from './training-actions'
import { trainingItem, trainingTabFromSearch, type TrainingTab } from '@/app/trainingNavigation'
import {
  AssignTrainingModal,
  AssessmentResultModal,
  AttendanceModal,
  ChangeAssignmentFormatModal,
  CreateEventModal,
  CreateProgramModal,
  EventSummary,
  EventQrModal,
} from './TrainingModals'
import {
  ASSIGNMENT_STATUS_LABEL,
  CERTIFICATE_STATUS_LABEL,
  FORMAT_LABEL,
  PROGRAM_STATUS_LABEL,
  STAGE_STATUS_LABEL,
  STAGE_TYPE_LABEL,
  chipClass,
  dateOnly,
  dateTime,
  programProgress,
} from './training-ui'
import { CourseEditorDrawer } from './CourseEditorDrawer'
import { CertificateEditorModal } from './CertificateEditorModal'

/** What the three words of the training section mean; shown as a "?" next to the page title. */
const TRAINING_TERMS_HELP =
  'Программа: маршрут обучения из этапов (онлайн-курс, тест, очная встреча), с бонусом за прохождение и сертификатом. Онлайн-курс: сами уроки и тест, он входит в программу как один из этапов. Назначение: программа, выданная конкретному фармацевту, со сроком.'
const TRAINING_READ_ONLY_HELP =
  'Ваша роль в обучении только смотрит: программы, курсы и назначения менять нельзя. Править могут системный администратор и руководитель обучения.'

export default function LMSPage() {
  const exportAccess = useAdministrativeCapabilities()
  const legacyCsvAllowed =
    exportAccess.isSuccess &&
    exportAccess.isFetchedAfterMount &&
    !exportAccess.isError &&
    exportAccess.data?.managed === false
  const [searchParams, setSearchParams] = useSearchParams()
  const role = useUiStore((state) => state.authedUser?.role)
  const navigate = useNavigate()
  const isReadOnly = isTrainingReadOnlyRole(role)
  const trainingWorkspace = role ? isTrainingWorkspaceRole(role) : false
  const requestedPharmacistIds = useMemo(
    () => (searchParams.get('pharmacists') ?? '').split(',').filter(Boolean),
    [searchParams],
  )
  const requestedAssignment =
    !isReadOnly && searchParams.get('action') === 'assign' && requestedPharmacistIds.length > 0
  const tab = trainingTabFromSearch(searchParams, requestedAssignment)
  const currentSection = trainingItem(tab)
  const setTab = (nextTab: TrainingTab) => {
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('action')
    nextParams.delete('pharmacists')
    if (nextTab === 'overview') nextParams.delete('tab')
    else nextParams.set('tab', nextTab)
    setSearchParams(nextParams)
  }
  const [programModalOpen, setProgramModalOpen] = useState(false)
  const [programTarget, setProgramTarget] = useState<{
    program: TrainingProgramDto
    mode: 'edit' | 'duplicate'
  } | null>(null)
  const [assignmentModalOpen, setAssignmentModalOpen] = useState(false)
  const [eventModalOpen, setEventModalOpen] = useState(false)
  const [eventTarget, setEventTarget] = useState<OfflineEventDto | null>(null)
  const [courseModalOpen, setCourseModalOpen] = useState(false)
  const [courseImportOpen, setCourseImportOpen] = useState(false)
  const [courseTargetId, setCourseTargetId] = useState<string | null>(null)
  const [certificateEditorOpen, setCertificateEditorOpen] = useState(false)
  const [attendanceEvent, setAttendanceEvent] = useState<OfflineEventDto | null>(null)
  const [qrEvent, setQrEvent] = useState<OfflineEventDto | null>(null)
  const [resultTarget, setResultTarget] = useState<{
    assignment: TrainingAssignmentDto
    stage: TrainingAssignmentStageDto
  } | null>(null)
  const [formatTarget, setFormatTarget] = useState<TrainingAssignmentDto | null>(null)

  const dashboardQuery = useTrainingDashboard()
  const programsQuery = useTrainingPrograms()
  const assignmentsQuery = useTrainingAssignments()
  const eventsQuery = useOfflineEvents()
  const certificatesQuery = useTrainingCertificates()
  const coursesQuery = useCourses()
  const pharmacistsQuery = useTrainingPharmacists()

  const dashboard = dashboardQuery.data
  const programs = programsQuery.data ?? []
  const assignments = assignmentsQuery.data ?? []
  const events = eventsQuery.data ?? []
  const certificates = certificatesQuery.data ?? []
  const courses = coursesQuery.data ?? []
  const pharmacists = pharmacistsQuery.data ?? []
  const capabilities = dashboard?.capabilities
  const authorityFresh =
    exportAccess.isSuccess && exportAccess.isFetchedAfterMount && !exportAccess.isError
  const trainingActions: TrainingActions =
    authorityFresh && exportAccess.data?.managed === false
      ? null
      : authorityFresh
        ? (exportAccess.data?.trainingActions ?? {})
        : {}
  const allow = (key: string, legacy = false) => trainingAllowed(trainingActions, key, legacy)
  const createProgram = allow('programs.create', !!capabilities?.canManagePrograms)
  const editProgram = allow('programs.edit', !!capabilities?.canManagePrograms)
  const assignTraining = allow('assignments.assign', !!capabilities?.canManageAssignments)
  const changeFormat = allow('assignments.change_format', !!capabilities?.canManageAssignments)
  const createEvent = allow('events.create', !!capabilities?.canManageEvents)
  const editEvent = allow('events.edit', !!capabilities?.canManageEvents)
  const markAttendance = allow('attendance.mark', !!capabilities?.canMarkAttendance)
  const viewParticipants = allow('attendance.view', !!capabilities?.canMarkAttendance)
  const showEventQr = allow('events.show_qr', !!capabilities?.canMarkAttendance)
  const createCourse = allow('courses.create', !!capabilities?.canManagePrograms)
  const importCourse = allow('courses.import', !!capabilities?.canManagePrograms)
  const recordResults = allow('results.record_result', !!capabilities?.canRecordResults)
  const closeAssignmentModal = () => {
    setAssignmentModalOpen(false)
    if (requestedAssignment) {
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('action')
      nextParams.delete('pharmacists')
      nextParams.set('tab', 'assignments')
      setSearchParams(nextParams, { replace: true })
    }
  }

  const action = (() => {
    if (isReadOnly) {
      return (
        <span className="inline-flex items-center gap-1.5">
          <span className="chip chip-ink" data-testid="training-read-only">
            Только просмотр
          </span>
          <HelpTip topic="Только просмотр">{TRAINING_READ_ONLY_HELP}</HelpTip>
        </span>
      )
    }
    if (tab === 'programs' && createProgram) {
      return (
        <Button leading={<IconPlus size={15} />} onClick={() => setProgramModalOpen(true)}>
          Новая программа
        </Button>
      )
    }
    if (tab === 'assignments' && assignTraining) {
      return (
        <Button leading={<IconPlus size={15} />} onClick={() => setAssignmentModalOpen(true)}>
          Назначить обучение
        </Button>
      )
    }
    if (tab === 'events' && createEvent) {
      return (
        <Button leading={<IconPlus size={15} />} onClick={() => setEventModalOpen(true)}>
          Новое событие
        </Button>
      )
    }
    if (tab === 'courses' && (createCourse || importCourse)) {
      return (
        <div className="flex flex-wrap items-center gap-2">
          {importCourse && (
            <Button
              variant="outline"
              leading={<IconUpload size={15} />}
              onClick={() => setCourseImportOpen(true)}
            >
              Импорт из Excel
            </Button>
          )}
          {createCourse && (
            <Button leading={<IconPlus size={15} />} onClick={() => setCourseModalOpen(true)}>
              Новый курс
            </Button>
          )}
        </div>
      )
    }
    if (tab === 'certificates' && editProgram) {
      return (
        <Button leading={<IconEdit size={15} />} onClick={() => setCertificateEditorOpen(true)}>
          Редактор сертификата
        </Button>
      )
    }
    return undefined
  })()

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={trainingWorkspace ? currentSection.title : 'Обучение'}
        subtitle={
          trainingWorkspace
            ? currentSection.subtitle
            : 'Программы, назначения, очные события, контроль прохождения и сертификаты фармацевтов'
        }
        help={TRAINING_TERMS_HELP}
        actions={
          <div className="flex items-start gap-2">
            {action}
            {tab === 'courses' && (
              <ReportDownloadButton
                allowed={exportAccess.canExportTrainingCourses}
                path="/api/admin/training/exports/courses.xlsx"
                params={{}}
                filename="training-courses.xlsx"
                label="Excel: курсы"
                note="Все доступные курсы и статусы, без ключей тестов."
              />
            )}
            {tab === 'programs' && (
              <ReportDownloadButton
                allowed={exportAccess.canExportTrainingPrograms}
                path="/api/admin/training/exports/programs.xlsx"
                params={{}}
                filename="training-programs.xlsx"
                label="Excel: программы"
                note="Все доступные программы; поиск таблицы не фильтрует выгрузку."
              />
            )}
          </div>
        }
      />

      <div className="card px-3 pt-1 sm:px-5">
        <TrainingTabs
          value={tab}
          onChange={setTab}
          aiExam={
            role && canAccessSection(role, 'ai_exam')
              ? { label: 'AI-экзаменация', onOpen: () => navigate('/ai-exam') }
              : null
          }
        />
      </div>

      {dashboardQuery.isError && !dashboard ? (
        <>
          <Empty
            title="Не удалось загрузить раздел обучения"
            body={describeError(dashboardQuery.error)}
            icon={<IconLMS size={28} />}
            action={<Button onClick={() => dashboardQuery.refetch()}>Повторить</Button>}
          />
          {(tab === 'assignments' || tab === 'results') && (
            <div className="card p-4">
              <p className="mb-3 text-[13px] text-ink-500">
                Список сейчас недоступен. Отдельная выгрузка доступна только по своему праву и
                охватывает всю разрешённую историю без фильтров таблицы.
              </p>
              <TrainingLearningExport
                mode={tab}
                allowed={
                  tab === 'assignments'
                    ? exportAccess.canExportTrainingAssignments
                    : exportAccess.canExportTrainingResults
                }
              />
            </div>
          )}
        </>
      ) : tab === 'overview' ? (
        <OverviewTab
          dashboard={dashboard}
          loading={dashboardQuery.isLoading}
          assignments={assignments}
        />
      ) : tab === 'programs' ? (
        <ProgramsTab
          programs={programs}
          loading={programsQuery.isLoading}
          canManage={!!capabilities?.canManagePrograms}
          actions={trainingActions}
          onEdit={(program) => setProgramTarget({ program, mode: 'edit' })}
          onDuplicate={(program) => setProgramTarget({ program, mode: 'duplicate' })}
        />
      ) : tab === 'assignments' ? (
        <AssignmentsTab
          dashboard={dashboard}
          programs={programs}
          canManage={changeFormat}
          canExport={legacyCsvAllowed && !!capabilities?.canExport}
          canExportXlsx={exportAccess.canExportTrainingAssignments}
          onChangeFormat={setFormatTarget}
        />
      ) : tab === 'events' || tab === 'attendance' ? (
        <EventsTab
          events={events}
          loading={eventsQuery.isLoading}
          canManageEvents={editEvent}
          canMarkAttendance={viewParticipants}
          canShowQr={showEventQr}
          onEdit={setEventTarget}
          onParticipants={setAttendanceEvent}
          onQr={setQrEvent}
        />
      ) : tab === 'courses' ? (
        <CoursesTab
          courses={courses}
          loading={coursesQuery.isLoading}
          canManage={allow('courses.archive', !!capabilities?.canManagePrograms)}
          onOpen={(course) => setCourseTargetId(course.id)}
        />
      ) : tab === 'results' ? (
        <ResultsTab
          assignments={assignments}
          loading={assignmentsQuery.isLoading}
          canRecord={recordResults}
          canExportXlsx={exportAccess.canExportTrainingResults}
          onRecord={setResultTarget}
        />
      ) : tab === 'certificates' ? (
        <CertificatesTab certificates={certificates} loading={certificatesQuery.isLoading} />
      ) : tab === 'analytics' ? (
        <AnalyticsTab
          dashboard={dashboard}
          assignments={assignments}
          canExport={legacyCsvAllowed && !!capabilities?.canExport}
          canExportXlsx={exportAccess.canExportTrainingAssignments}
        />
      ) : (
        <TrainingSettingsTab capabilities={capabilities} />
      )}

      {programModalOpen && createProgram && (
        <CreateProgramModal
          open
          onClose={() => setProgramModalOpen(false)}
          courses={courses}
          canPublish={allow('programs.publish', true)}
          canConfigureBonus={allow('programs.configure_bonus', true)}
          canUpload={allow('programs.upload', true)}
        />
      )}
      {programTarget &&
        (programTarget.mode === 'duplicate'
          ? createProgram &&
            ((programTarget.program.completionBonus === 0 &&
              programTarget.program.stages.every((stage) => stage.bonus === 0)) ||
              allow('programs.configure_bonus', true))
          : editProgram &&
            (!['published', 'scheduled', 'paused'].includes(programTarget.program.status) ||
              allow('programs.publish', true))) && (
          <CreateProgramModal
            key={`${programTarget.mode}-${programTarget.program.id}-${programTarget.program.version}`}
            open
            onClose={() => setProgramTarget(null)}
            courses={courses}
            program={programTarget.program}
            mode={programTarget.mode}
            canPublish={allow('programs.publish', true)}
            canConfigureBonus={allow('programs.configure_bonus', true)}
            canUpload={allow('programs.upload', true)}
          />
        )}
      {(assignmentModalOpen || requestedAssignment) && assignTraining && (
        <AssignTrainingModal
          key={requestedPharmacistIds.join(':') || 'manual-assignment'}
          open
          onClose={closeAssignmentModal}
          programs={programs}
          events={events}
          pharmacists={pharmacists}
          initialPharmacistIds={requestedPharmacistIds}
        />
      )}
      {eventModalOpen && createEvent && (
        <CreateEventModal open onClose={() => setEventModalOpen(false)} programs={programs} />
      )}
      {eventTarget && editEvent && (
        <CreateEventModal
          key={`event-${eventTarget.id}-${eventTarget.updatedAt}`}
          open
          onClose={() => setEventTarget(null)}
          programs={programs}
          event={eventTarget}
        />
      )}
      {createCourse && (
        <CreateCourseModal
          open={courseModalOpen}
          onClose={() => setCourseModalOpen(false)}
          canPublish={allow('courses.publish', true)}
          canConfigureBonus={allow('courses.configure_bonus', true)}
        />
      )}
      {courseImportOpen && importCourse && (
        <ImportCourseModal
          open
          onClose={() => setCourseImportOpen(false)}
          onImported={(course) => setCourseTargetId(course.id)}
        />
      )}
      {certificateEditorOpen && editProgram && (
        <CertificateEditorModal
          open
          onClose={() => setCertificateEditorOpen(false)}
          programs={programs.filter(
            (program) =>
              !['published', 'scheduled', 'paused'].includes(program.status) ||
              allow('programs.publish', true),
          )}
          canUpload={allow('programs.upload', true)}
        />
      )}
      <CourseEditorDrawer
        key={courseTargetId ?? 'closed-course-editor'}
        courseId={courseTargetId}
        fallbackCourse={courses.find((course) => course.id === courseTargetId)}
        canManage={!!capabilities?.canManagePrograms}
        actions={trainingActions}
        onClose={() => setCourseTargetId(null)}
      />
      {viewParticipants && (
        <AttendanceModal
          event={attendanceEvent}
          canMark={markAttendance}
          onClose={() => setAttendanceEvent(null)}
        />
      )}
      <EventQrModal event={showEventQr ? qrEvent : null} onClose={() => setQrEvent(null)} />
      {recordResults && (
        <AssessmentResultModal target={resultTarget} onClose={() => setResultTarget(null)} />
      )}
      {formatTarget && changeFormat && (
        <ChangeAssignmentFormatModal
          key={formatTarget.id}
          assignment={formatTarget}
          program={programs.find((program) => program.id === formatTarget.programId) ?? null}
          events={events}
          onClose={() => setFormatTarget(null)}
        />
      )}
    </div>
  )
}

// brand-green-* в этой теме терракотовый и рядом с красным «Просрочено» сливается: завершённым настоящий зелёный.
const PROGRESS_PARTS = [
  ['completed', 'Завершено', 'bg-accent-success'],
  ['inProgress', 'В процессе', 'bg-accent-amber'],
  ['notStarted', 'Не начато', 'bg-ink-300'],
  ['overdue', 'Просрочено', 'bg-accent-danger'],
] as const

/** График прохождения по каждой программе (Григорий, 27.11.2026). */
function ProgramProgressSection({ assignments }: { assignments: TrainingAssignmentDto[] }) {
  const rows = programProgress(assignments)
  if (rows.length === 0) return null
  return (
    <section className="card p-5" data-testid="training-program-progress">
      <h2 className="text-[15px] font-extrabold text-ink-900">Прохождение по программам</h2>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-500">
        {PROGRESS_PARTS.map(([key, label, color]) => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <span className={`h-2.5 w-2.5 rounded-sm ${color}`} aria-hidden="true" />
            {label}
          </span>
        ))}
      </div>
      <ul className="mt-4 space-y-4">
        {rows.map((row) => (
          <li key={row.programId}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[13px]">
              <span className="min-w-0 break-words font-semibold text-ink-800">{row.name}</span>
              <span className="num shrink-0 text-ink-600">
                завершили {row.completed} из {row.total} ·{' '}
                {Math.round((row.completed * 100) / row.total)}%
              </span>
            </div>
            <div
              className="mt-1.5 flex h-3 gap-[2px]"
              role="img"
              aria-label={`${row.name}: завершено ${row.completed}, в процессе ${row.inProgress}, не начато ${row.notStarted}, просрочено ${row.overdue} из ${row.total}`}
            >
              {PROGRESS_PARTS.map(([key, label, color]) =>
                row[key] > 0 ? (
                  <div
                    key={key}
                    className={`min-w-[6px] rounded-sm ${color}`}
                    style={{ flexGrow: row[key], flexBasis: 0 }}
                    title={`${label}: ${row[key]}`}
                  />
                ) : null,
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function OverviewTab({
  dashboard,
  loading,
  assignments,
}: {
  dashboard: ReturnType<typeof useTrainingDashboard>['data']
  loading: boolean
  assignments: TrainingAssignmentDto[]
}) {
  if (loading || !dashboard) return <LoadingBlock label="Загружаем показатели обучения…" />
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Metric
          label="Активные программы"
          value={formatNum(dashboard.activePrograms)}
          accent="ink"
          icon={<IconLMS size={17} />}
        />
        <Metric
          label="Назначено"
          value={formatNum(dashboard.totalAssignments)}
          accent="blue"
          icon={<IconUsers size={17} />}
        />
        <Metric
          label="Завершено"
          value={formatNum(dashboard.completed)}
          accent="green"
          icon={<IconCheck size={17} />}
        />
        <Metric
          label="Процент завершения"
          value={`${dashboard.completionRatePct}%`}
          accent="purple"
          icon={<IconPlayCircle size={17} />}
        />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="card p-5">
          <h2 className="text-[15px] font-extrabold text-ink-900">Состояние назначений</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-5">
            <CompactMetric label="Не начато" value={dashboard.notStarted} />
            <CompactMetric label="В процессе" value={dashboard.inProgress} />
            <CompactMetric label="Просрочено" value={dashboard.overdue} danger />
            <CompactMetric
              label="Средний балл"
              value={dashboard.averageScore == null ? '—' : `${dashboard.averageScore}%`}
            />
          </div>
          <div className="mt-5">
            <ProgressBar value={dashboard.completionRatePct} height={8} />
            <div className="mt-2 flex justify-between text-[11px] text-ink-500">
              <span>Общий прогресс сети</span>
              <span className="num font-bold">
                {dashboard.completed} из {dashboard.totalAssignments}
              </span>
            </div>
          </div>
        </section>
        <section className="card p-5">
          <h2 className="text-[15px] font-extrabold text-ink-900">Результаты</h2>
          <dl className="mt-4 divide-y divide-ink-100 text-[13px]">
            <InfoRow label="Сертификатов выдано" value={formatNum(dashboard.certificates)} />
            <InfoRow
              label="Бонусов начислено"
              value={
                dashboard.rewardsIssued == null ? 'Нет доступа' : formatKzt(dashboard.rewardsIssued)
              }
            />
            <InfoRow
              label="Посещение подтверждено"
              value={formatNum(dashboard.attendanceConfirmed)}
            />
            <InfoRow label="Неявки" value={formatNum(dashboard.noShows)} />
          </dl>
        </section>
      </div>
      <ProgramProgressSection assignments={assignments} />
      <section className="card p-5">
        <h2 className="text-[15px] font-extrabold text-ink-900">Назначения по формату</h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
          {(Object.keys(FORMAT_LABEL) as Array<keyof typeof FORMAT_LABEL>).map((format) => (
            <div key={format} className="hairline rounded-lg border px-4 py-3">
              <div className="text-[12px] font-semibold text-ink-500">{FORMAT_LABEL[format]}</div>
              <div className="num mt-1 text-[22px] font-extrabold text-ink-900">
                {formatNum(dashboard.byFormat[format] ?? 0)}
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}

function ProgramsTab({
  programs,
  loading,
  canManage,
  actions,
  onEdit,
  onDuplicate,
}: {
  programs: TrainingProgramDto[]
  loading: boolean
  canManage: boolean
  actions: TrainingActions
  onEdit: (program: TrainingProgramDto) => void
  onDuplicate: (program: TrainingProgramDto) => void
}) {
  const toast = useToast()
  const update = useUpdateTrainingProgram()
  const [query, setQuery] = useState('')
  const visible = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return programs.filter(
      (program) =>
        !normalized ||
        `${program.name} ${program.brand} ${program.category}`.toLowerCase().includes(normalized),
    )
  }, [programs, query])

  const changeStatus = (program: TrainingProgramDto, status: TrainingProgramStatus) => {
    if (
      status === 'archived' &&
      !confirm(`Архивировать программу «${program.name}»? История назначений сохранится.`)
    ) {
      return
    }
    update.mutate(
      { id: program.id, patch: { status } },
      {
        onSuccess: () => toast.push(`Статус программы «${program.name}» обновлён`),
        onError: (error) => toast.push(describeError(error)),
      },
    )
  }

  if (loading) return <LoadingBlock label="Загружаем программы…" />
  return (
    <TableSection
      search={
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Название, бренд или категория"
          className="!h-9 w-[340px]"
        />
      }
      empty={visible.length === 0}
      emptyLabel="Программ обучения пока нет"
    >
      <table className="w-full text-[13px]" data-testid="training-programs-table">
        <thead className="hairline border-b text-left text-[11px] font-bold uppercase text-ink-500">
          <tr>
            <th className="px-5 py-2.5">Программа</th>
            <th className="px-3 py-2.5">Маршрут</th>
            <th className="px-3 py-2.5">Формат</th>
            <th className="px-3 py-2.5">Назначено</th>
            <th className="px-3 py-2.5">Статус</th>
            <th className="px-5 py-2.5" />
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {visible.map((program) => (
            <tr key={program.id} className="hover:bg-paper-hover">
              <td className="px-5 py-3">
                <div className="font-extrabold text-ink-900">{program.name}</div>
                <div className="mt-0.5 text-[11px] text-ink-500">
                  v{program.version} · {program.category || 'Без категории'} · бонус{' '}
                  {formatKzt(program.completionBonus)}
                </div>
              </td>
              <td className="px-3 py-3">
                <div className="flex max-w-[360px] flex-col gap-1.5">
                  {program.allowedFormats.map((format) => (
                    <div key={format} className="flex items-center gap-1.5">
                      <span className="w-16 text-[10px] font-bold uppercase text-ink-500">
                        {FORMAT_LABEL[format]}
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {program.stages
                          .filter((stage) => stage.applicableFormats.includes(format))
                          .map((stage) => (
                            <span key={`${format}-${stage.id}`} className="chip chip-ink">
                              {STAGE_TYPE_LABEL[stage.type]}
                            </span>
                          ))}
                      </div>
                    </div>
                  ))}
                </div>
              </td>
              <td className="px-3 py-3 text-ink-700">
                {program.allowedFormats.map((format) => FORMAT_LABEL[format]).join(', ')}
              </td>
              <td className="px-3 py-3">
                <div className="num font-bold">{formatNum(program.assignments)}</div>
                {program.assignments > 0 && (
                  <div className="mt-0.5 whitespace-nowrap text-[11px] text-ink-500">
                    {`выполнили ${formatNum(program.completedAssignments)} из ${formatNum(program.assignments)}`}
                  </div>
                )}
              </td>
              <td className="px-3 py-3">
                <span className={`chip ${chipClass(program.status)}`}>
                  {PROGRAM_STATUS_LABEL[program.status]}
                </span>
              </td>
              <td className="px-5 py-3 text-right">
                {program.status !== 'archived' && (
                  <div className="flex items-center justify-end gap-1.5">
                    {trainingAllowed(actions, 'programs.edit', canManage) &&
                      (!['published', 'scheduled', 'paused'].includes(program.status) ||
                        trainingAllowed(actions, 'programs.publish', canManage)) && (
                        <IconButton
                          aria-label="Редактировать программу"
                          tip="Редактировать программу"
                          disabled={update.isPending}
                          onClick={() => onEdit(program)}
                        >
                          <IconEdit size={16} />
                        </IconButton>
                      )}
                    {trainingAllowed(actions, 'programs.create', canManage) &&
                      ((program.completionBonus === 0 &&
                        program.stages.every((stage) => stage.bonus === 0)) ||
                        trainingAllowed(actions, 'programs.configure_bonus', canManage)) && (
                        <IconButton
                          aria-label="Создать копию"
                          tip="Создать копию"
                          disabled={update.isPending}
                          onClick={() => onDuplicate(program)}
                        >
                          <IconDuplicate size={16} />
                        </IconButton>
                      )}
                    {trainingAllowed(actions, 'programs.edit', canManage) &&
                      trainingAllowed(actions, 'programs.publish', canManage) && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={update.isPending}
                          onClick={() =>
                            changeStatus(
                              program,
                              program.status === 'published' ? 'paused' : 'published',
                            )
                          }
                        >
                          {program.status === 'published' ? 'Приостановить' : 'Опубликовать'}
                        </Button>
                      )}
                    {trainingAllowed(actions, 'programs.edit', canManage) &&
                      (!['published', 'scheduled', 'paused'].includes(program.status) ||
                        trainingAllowed(actions, 'programs.publish', canManage)) && (
                        <IconButton
                          aria-label="Архивировать программу"
                          tip="Архивировать программу"
                          disabled={update.isPending}
                          onClick={() => changeStatus(program, 'archived')}
                        >
                          <IconArchive size={16} />
                        </IconButton>
                      )}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableSection>
  )
}

function AssignmentsTab({
  dashboard,
  programs,
  canManage,
  canExport,
  canExportXlsx,
  onChangeFormat,
}: {
  dashboard: TrainingDashboardDto | undefined
  programs: TrainingProgramDto[]
  canManage: boolean
  canExport: boolean
  canExportXlsx: boolean
  onChangeFormat: (assignment: TrainingAssignmentDto) => void
}) {
  const toast = useToast()
  const [query, setQuery] = useState('')
  const [format, setFormat] = useState<TrainingFormat | 'all'>('all')
  const [status, setStatus] = useState<TrainingAssignmentStatus | 'all'>('all')
  const [programId, setProgramId] = useState('all')
  const [page, setPage] = useState(0)
  const [exporting, setExporting] = useState(false)
  const deferredQuery = useDeferredValue(query.trim())
  const pageQuery = useTrainingAssignmentPage({
    format: format === 'all' ? undefined : format,
    status: status === 'all' ? undefined : status,
    programId: programId === 'all' ? undefined : programId,
    q: deferredQuery || undefined,
    page,
    size: 25,
  })
  const pageData = pageQuery.data
  const visible = pageData?.items ?? []
  const totalAssignments = dashboard?.totalAssignments ?? pageData?.total ?? 0
  const inProgressAssignments =
    dashboard?.inProgress ?? visible.filter((item) => item.status === 'in_progress').length
  const completedAssignments =
    dashboard?.completed ?? visible.filter((item) => item.status === 'completed').length
  const overdueAssignments =
    dashboard?.overdue ?? visible.filter((item) => item.status === 'overdue').length
  const todayLabel = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())

  const exportCsv = async () => {
    setExporting(true)
    try {
      const blob = await downloadTrainingAssignments({
        format: format === 'all' ? undefined : format,
        status: status === 'all' ? undefined : status,
        programId: programId === 'all' ? undefined : programId,
        q: query.trim() || undefined,
      })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `training-assignments-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
      toast.push('Отчёт сформирован с учётом текущих фильтров')
    } catch (error) {
      toast.push(describeError(error))
    } finally {
      setExporting(false)
    }
  }

  const copyLearnerLink = async (assignment: TrainingAssignmentDto) => {
    const url = new URL(`/learn/course/${assignment.id}`, window.location.origin).toString()
    try {
      await navigator.clipboard.writeText(url)
      toast.push(`Ссылка для ${assignment.pharmacistName} скопирована`)
    } catch {
      toast.push('Не удалось скопировать ссылку на курс')
    }
  }

  if (pageQuery.isLoading) return <LoadingBlock label="Загружаем назначения…" />
  return (
    <div className="flex flex-col gap-4">
      <section
        className="card grid grid-cols-2 overflow-hidden sm:grid-cols-[repeat(4,minmax(0,1fr))_190px]"
        data-testid="assignment-summary"
      >
        <AssignmentSummaryMetric label="Всего назначений" value={totalAssignments} />
        <AssignmentSummaryMetric
          label="В процессе"
          value={inProgressAssignments}
          progress={totalAssignments ? (inProgressAssignments / totalAssignments) * 100 : 0}
        />
        <AssignmentSummaryMetric
          label="Завершено"
          value={completedAssignments}
          progress={totalAssignments ? (completedAssignments / totalAssignments) * 100 : 0}
          tone="success"
        />
        <AssignmentSummaryMetric
          label="Просрочено"
          value={overdueAssignments}
          progress={totalAssignments ? (overdueAssignments / totalAssignments) * 100 : 0}
          tone="danger"
        />
        <div className="col-span-2 flex items-center border-ink-100 px-4 py-3 sm:col-span-1 sm:border-l sm:px-5">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-400">
              Сегодня
            </div>
            <div className="mt-1 text-[13px] font-extrabold capitalize text-ink-800">
              {todayLabel}
            </div>
          </div>
        </div>
      </section>

      <TableSection
        search={
          <div className="flex w-full flex-wrap items-center gap-2">
            <SearchInput
              value={query}
              onChange={(value) => {
                setQuery(value)
                setPage(0)
              }}
              placeholder="Фармацевт, аптека или программа"
              className="!h-9 min-w-[260px] flex-1"
            />
            <Select
              ariaLabel="Программа назначений"
              value={programId}
              onChange={(value) => {
                setProgramId(value)
                setPage(0)
              }}
              className="w-[210px]"
              options={[
                { value: 'all', label: 'Все программы' },
                ...programs.map((program) => ({ value: program.id, label: program.name })),
              ]}
            />
            <Select
              ariaLabel="Формат назначений"
              value={format}
              onChange={(value) => {
                setFormat(value as TrainingFormat | 'all')
                setPage(0)
              }}
              className="w-[150px]"
              options={[
                { value: 'all', label: 'Все форматы' },
                ...Object.entries(FORMAT_LABEL).map(([value, label]) => ({ value, label })),
              ]}
            />
            <Select
              ariaLabel="Статус назначений"
              value={status}
              onChange={(value) => {
                setStatus(value as TrainingAssignmentStatus | 'all')
                setPage(0)
              }}
              className="w-[190px]"
              options={[
                { value: 'all', label: 'Все статусы' },
                ...Object.entries(ASSIGNMENT_STATUS_LABEL).map(([value, label]) => ({
                  value,
                  label,
                })),
              ]}
            />
            {canExport && (
              <Button
                size="sm"
                variant="outline"
                leading={<IconDownload size={15} />}
                disabled={exporting}
                onClick={exportCsv}
              >
                {exporting ? 'Экспорт…' : 'CSV'}
              </Button>
            )}
            <TrainingProgressExport
              allowed={canExportXlsx}
              filter={{
                format: format === 'all' ? undefined : format,
                status: status === 'all' ? undefined : status,
                programId: programId === 'all' ? undefined : programId,
              }}
            />
            <TrainingLearningExport
              mode="assignments"
              allowed={canExportXlsx}
              nameSearch={query}
              filter={{
                format: format === 'all' ? undefined : format,
                status: status === 'all' ? undefined : status,
                programId: programId === 'all' ? undefined : programId,
              }}
            />
          </div>
        }
        empty={visible.length === 0}
        emptyLabel="Назначений пока нет"
      >
        <table className="w-full text-[13px]" data-testid="training-assignments-table">
          <thead className="hairline border-b text-left text-[11px] font-bold uppercase text-ink-500">
            <tr>
              <th className="px-5 py-2.5">Фармацевт</th>
              <th className="px-3 py-2.5">Программа</th>
              <th className="px-3 py-2.5">Формат</th>
              <th className="px-3 py-2.5">Срок</th>
              <th className="px-3 py-2.5">Прогресс</th>
              <th className="px-3 py-2.5">Статус</th>
              <th className="px-5 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {visible.map((assignment) => (
              <tr key={assignment.id} className="hover:bg-paper-hover">
                <td className="px-5 py-3">
                  <div className="font-extrabold text-ink-900">{assignment.pharmacistName}</div>
                  <div className="text-[11px] text-ink-500">
                    {assignment.pharmacyName} · {assignment.city}
                  </div>
                </td>
                <td className="px-3 py-3 font-semibold text-ink-800">{assignment.programName}</td>
                <td className="px-3 py-3">{FORMAT_LABEL[assignment.format]}</td>
                <td className="num px-3 py-3 text-ink-600">{dateOnly(assignment.dueAt)}</td>
                <td className="px-3 py-3">
                  <div className="flex min-w-[130px] items-center gap-2">
                    <ProgressBar value={assignment.progressPct} />
                    <span className="num w-9 text-right text-[11px] font-bold">
                      {assignment.progressPct}%
                    </span>
                  </div>
                </td>
                <td className="px-3 py-3">
                  <span className={`chip ${chipClass(assignment.status)}`}>
                    {ASSIGNMENT_STATUS_LABEL[assignment.status]}
                  </span>
                </td>
                <td className="px-5 py-3 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <IconButton
                      tip="Скопировать ссылку для фармацевта"
                      aria-label={`Скопировать ссылку на курс для ${assignment.pharmacistName}`}
                      onClick={() => void copyLearnerLink(assignment)}
                    >
                      <Copy size={16} />
                    </IconButton>
                    {canManage && assignment.status !== 'cancelled' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onChangeFormat(assignment)}
                      >
                        Сменить формат
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {(pageData?.total ?? 0) > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 px-5 py-3 text-[12px] text-ink-600">
            <span>
              Показано {page * 25 + 1}–{Math.min((page + 1) * 25, pageData?.total ?? 0)} из{' '}
              {formatNum(pageData?.total ?? 0)}
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page === 0 || pageQuery.isFetching}
                onClick={() => setPage((value) => Math.max(0, value - 1))}
              >
                Назад
              </Button>
              <span className="num min-w-[92px] text-center">
                Страница {page + 1} из {Math.max(1, pageData?.totalPages ?? 1)}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page + 1 >= (pageData?.totalPages ?? 0) || pageQuery.isFetching}
                onClick={() => setPage((value) => value + 1)}
              >
                Далее
              </Button>
            </div>
          </div>
        )}
      </TableSection>
    </div>
  )
}

function AssignmentSummaryMetric({
  label,
  value,
  progress,
  tone = 'primary',
}: {
  label: string
  value: number
  progress?: number
  tone?: 'primary' | 'success' | 'danger'
}) {
  const fill =
    tone === 'success'
      ? 'bg-accent-success'
      : tone === 'danger'
        ? 'bg-accent-danger'
        : 'bg-brand-green-500'
  return (
    <div className="border-r border-ink-100 px-4 py-3 last:border-r-0 max-sm:border-b max-sm:even:border-r-0 sm:px-5">
      <div className="flex items-baseline justify-between gap-3">
        <div className="num text-[22px] font-extrabold tracking-[-0.02em] text-ink-900">
          {formatNum(value)}
        </div>
        {progress !== undefined && (
          <span className="num text-[10px] font-bold text-ink-400">{Math.round(progress)}%</span>
        )}
      </div>
      <div className="mt-0.5 text-[11px] font-semibold text-ink-500">{label}</div>
      {progress !== undefined && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-100">
          <div
            className={`h-full rounded-full ${fill}`}
            style={{ width: `${Math.min(100, progress)}%` }}
          />
        </div>
      )}
    </div>
  )
}

function ResultsTab({
  assignments,
  loading,
  canRecord,
  canExportXlsx,
  onRecord,
}: {
  assignments: TrainingAssignmentDto[]
  loading: boolean
  canRecord: boolean
  canExportXlsx: boolean
  onRecord: (target: {
    assignment: TrainingAssignmentDto
    stage: TrainingAssignmentStageDto
  }) => void
}) {
  const [query, setQuery] = useState('')
  const rows = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return assignments.flatMap((assignment) =>
      assignment.stages
        .filter((stage) => ['test', 'ai_exam', 'manual_review'].includes(stage.type))
        .filter(
          (stage) =>
            !normalized ||
            `${assignment.pharmacistName} ${assignment.programName} ${stage.title}`
              .toLowerCase()
              .includes(normalized),
        )
        .map((stage) => ({ assignment, stage })),
    )
  }, [assignments, query])

  if (loading) return <LoadingBlock label="Загружаем результаты…" />
  return (
    <TableSection
      search={
        <div className="flex items-start gap-3">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Фармацевт, программа или этап"
            className="!h-9 w-[360px]"
          />
          <TrainingLearningExport mode="results" allowed={canExportXlsx} nameSearch={query} />
        </div>
      }
      empty={rows.length === 0}
      emptyLabel="Этапов аттестации пока нет"
    >
      <table className="w-full text-[13px]" data-testid="training-results-table">
        <thead className="hairline border-b text-left text-[11px] font-bold uppercase text-ink-500">
          <tr>
            <th className="px-5 py-2.5">Фармацевт</th>
            <th className="px-3 py-2.5">Программа</th>
            <th className="px-3 py-2.5">Этап</th>
            <th className="px-3 py-2.5">Попытки</th>
            <th className="px-3 py-2.5">Результат</th>
            <th className="px-3 py-2.5">Статус</th>
            <th className="px-5 py-2.5" />
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {rows.map(({ assignment, stage }) => (
            <tr key={stage.id} className="hover:bg-paper-hover">
              <td className="px-5 py-3">
                <div className="font-extrabold text-ink-900">{assignment.pharmacistName}</div>
                <div className="text-[11px] text-ink-500">{assignment.pharmacyName}</div>
              </td>
              <td className="px-3 py-3 font-semibold text-ink-800">{assignment.programName}</td>
              <td className="px-3 py-3">
                <div className="font-semibold text-ink-800">{stage.title}</div>
                <div className="text-[11px] text-ink-500">{STAGE_TYPE_LABEL[stage.type]}</div>
              </td>
              <td className="num px-3 py-3">
                {stage.attemptsUsed}/{stage.maxAttempts ?? '∞'}
              </td>
              <td className="num px-3 py-3">{stage.score == null ? '—' : `${stage.score}%`}</td>
              <td className="px-3 py-3">
                <span className={`chip ${chipClass(stage.status)}`}>
                  {STAGE_STATUS_LABEL[stage.status]}
                </span>
              </td>
              <td className="px-5 py-3 text-right">
                {canRecord && !['completed', 'skipped', 'locked'].includes(stage.status) && (
                  <Button size="sm" onClick={() => onRecord({ assignment, stage })}>
                    Записать результат
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableSection>
  )
}

function EventsTab({
  events,
  loading,
  canManageEvents,
  canMarkAttendance,
  canShowQr,
  onEdit,
  onParticipants,
  onQr,
}: {
  events: OfflineEventDto[]
  loading: boolean
  canManageEvents: boolean
  canMarkAttendance: boolean
  canShowQr: boolean
  onEdit: (event: OfflineEventDto) => void
  onParticipants: (event: OfflineEventDto) => void
  onQr: (event: OfflineEventDto) => void
}) {
  if (loading) return <LoadingBlock label="Загружаем события…" />
  return (
    <TableSection empty={events.length === 0} emptyLabel="Очных событий пока нет">
      <table className="w-full text-[13px]" data-testid="training-events-table">
        <thead className="hairline border-b text-left text-[11px] font-bold uppercase text-ink-500">
          <tr>
            <th className="px-5 py-2.5">Событие</th>
            <th className="px-3 py-2.5">Дата и время</th>
            <th className="px-3 py-2.5">Место</th>
            <th className="px-3 py-2.5">Тренер</th>
            <th className="px-3 py-2.5">Участники</th>
            <th className="px-5 py-2.5" />
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {events.map((event) => (
            <tr key={event.id} className="hover:bg-paper-hover">
              <td className="px-5 py-3">
                <div className="font-extrabold text-ink-900">{event.title}</div>
                <div className="text-[11px] text-ink-500">{event.programName}</div>
              </td>
              <td className="num px-3 py-3 text-ink-700">{dateTime(event.startsAt)}</td>
              <td className="px-3 py-3 text-ink-700">
                {event.city || '—'}
                <div className="text-[11px] text-ink-500">{event.address}</div>
              </td>
              <td className="px-3 py-3 text-ink-700">
                {event.trainerName || event.organizer || '—'}
              </td>
              <td className="px-3 py-3">
                <EventSummary event={event} />
              </td>
              <td className="px-5 py-3 text-right">
                {(canManageEvents || canMarkAttendance || canShowQr) && (
                  <div className="flex justify-end gap-2">
                    {canManageEvents && event.status !== 'archived' && (
                      <IconButton
                        aria-label="Редактировать событие"
                        tip="Редактировать событие"
                        onClick={() => onEdit(event)}
                      >
                        <IconEdit size={16} />
                      </IconButton>
                    )}
                    {canShowQr && (
                      <Button
                        size="sm"
                        variant="ghost"
                        leading={<QrCode size={15} />}
                        onClick={() => onQr(event)}
                      >
                        QR-код
                      </Button>
                    )}
                    {canMarkAttendance && (
                      <Button size="sm" variant="outline" onClick={() => onParticipants(event)}>
                        Участники
                      </Button>
                    )}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableSection>
  )
}

function CoursesTab({
  courses,
  loading,
  canManage,
  onOpen,
}: {
  courses: CourseDto[]
  loading: boolean
  canManage: boolean
  onOpen: (course: CourseDto) => void
}) {
  if (loading) return <LoadingBlock label="Загружаем онлайн-курсы…" />
  return (
    <TableSection empty={courses.length === 0} emptyLabel="Онлайн-курсов пока нет">
      <table className="w-full text-[13px]" data-testid="lms-courses-table">
        <thead className="hairline border-b text-left text-[11px] font-bold uppercase text-ink-500">
          <tr>
            <th className="px-5 py-2.5">Курс</th>
            <th className="px-3 py-2.5">Материалы</th>
            <th className="px-3 py-2.5">Фармацевты</th>
            <th className="px-3 py-2.5">Статус</th>
            <th className="px-5 py-2.5" />
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {courses.map((course) => (
            <CourseRow key={course.id} course={course} canManage={canManage} onOpen={onOpen} />
          ))}
        </tbody>
      </table>
    </TableSection>
  )
}

function CourseRow({
  course,
  canManage,
  onOpen,
}: {
  course: CourseDto
  canManage: boolean
  onOpen: (course: CourseDto) => void
}) {
  const toast = useToast()
  const remove = useDeleteCourse()
  const statusLabel: Record<CourseStatus, string> = {
    published: 'Опубликован',
    draft: 'Черновик',
    archived: 'Архив',
  }
  return (
    <tr className="hover:bg-paper-hover">
      <td className="px-5 py-3">
        <button
          type="button"
          className="text-left font-extrabold text-ink-900 hover:text-brand-green-700"
          onClick={() => onOpen(course)}
        >
          {course.title}
        </button>
        <div className="text-[11px] text-ink-500">{course.category || 'Без категории'}</div>
      </td>
      <td className="px-3 py-3 text-ink-700">
        {course.lessons} уроков · {course.durationMin} мин.
      </td>
      <td className="num px-3 py-3 text-ink-700">
        {course.completed} / {course.enrolled}
      </td>
      <td className="px-3 py-3">
        <span className={`chip ${chipClass(course.status)}`}>{statusLabel[course.status]}</span>
      </td>
      <td className="px-5 py-3 text-right">
        <div className="flex items-center justify-end gap-1">
          <IconButton
            tip="Открыть курс"
            aria-label={`Открыть курс ${course.title}`}
            onClick={() => onOpen(course)}
          >
            <Eye size={16} />
          </IconButton>
          {canManage && course.status !== 'archived' && (
            <button
              type="button"
              aria-label={`Архивировать курс ${course.title}`}
              className="text-ink-400 hover:text-accent-danger"
              onClick={() => {
                if (!confirm(`Архивировать курс «${course.title}»? История обучения сохранится.`))
                  return
                remove.mutate(course.id, {
                  onSuccess: () => toast.push('Курс архивирован'),
                  onError: (error) => toast.push(describeError(error)),
                })
              }}
            >
              <IconArchive size={16} />
            </button>
          )}
        </div>
      </td>
    </tr>
  )
}

function CertificatesTab({
  certificates,
  loading,
}: {
  certificates: ReturnType<typeof useTrainingCertificates>['data'] extends infer T
    ? NonNullable<T>
    : never
  loading: boolean
}) {
  if (loading) return <LoadingBlock label="Загружаем сертификаты…" />
  return (
    <TableSection empty={certificates.length === 0} emptyLabel="Сертификатов пока нет">
      <table className="w-full text-[13px]" data-testid="training-certificates-table">
        <thead className="hairline border-b text-left text-[11px] font-bold uppercase text-ink-500">
          <tr>
            <th className="px-5 py-2.5">Номер</th>
            <th className="px-3 py-2.5">Фармацевт</th>
            <th className="px-3 py-2.5">Программа</th>
            <th className="px-3 py-2.5">Результат</th>
            <th className="px-3 py-2.5">Выдан</th>
            <th className="px-3 py-2.5">Действителен до</th>
            <th className="px-3 py-2.5">Статус</th>
            <th className="px-5 py-2.5" />
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {certificates.map((certificate) => (
            <tr key={certificate.id} className="hover:bg-paper-hover">
              <td className="num whitespace-nowrap px-5 py-3 font-bold text-ink-900">
                {certificate.number}
              </td>
              <td className="px-3 py-3 font-semibold text-ink-800">{certificate.pharmacistName}</td>
              <td className="px-3 py-3 text-ink-700">{certificate.programName}</td>
              <td className="num px-3 py-3">
                {certificate.score == null ? 'Без оценки' : `${certificate.score}%`}
              </td>
              {/* Дата и время выдачи (Григорий, 27.11.2026): видно, когда человек закончил программу. */}
              <td className="num whitespace-nowrap px-3 py-3 text-ink-600">
                {dateTime(certificate.issuedAt)}
              </td>
              <td className="num px-3 py-3 text-ink-600">
                {certificate.expiresAt ? dateOnly(certificate.expiresAt) : 'Бессрочно'}
              </td>
              <td className="px-3 py-3">
                <span className={`chip ${chipClass(certificate.status)}`}>
                  {CERTIFICATE_STATUS_LABEL[certificate.status] ?? certificate.status}
                </span>
              </td>
              <td className="px-5 py-3 text-right">
                {certificate.pdfUrl && (
                  <a
                    href={certificate.pdfUrl}
                    // Download in the background: the admin page stays where it is.
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex text-brand-green-700"
                    aria-label="Скачать сертификат"
                    title="Скачать сертификат"
                  >
                    <IconDownload size={17} />
                  </a>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableSection>
  )
}

function AnalyticsTab({
  dashboard,
  assignments,
  canExport,
  canExportXlsx,
}: {
  dashboard: ReturnType<typeof useTrainingDashboard>['data']
  assignments: TrainingAssignmentDto[]
  canExport: boolean
  canExportXlsx: boolean
}) {
  const toast = useToast()
  const [exporting, setExporting] = useState(false)
  if (!dashboard) return <LoadingBlock label="Загружаем аналитику…" />

  const rows = (Object.keys(FORMAT_LABEL) as TrainingFormat[]).map((format) => {
    const scoped = assignments.filter((assignment) => assignment.format === format)
    const started = scoped.filter(
      (assignment) => assignment.status !== 'not_started' && assignment.status !== 'scheduled',
    ).length
    const completed = scoped.filter((assignment) => assignment.status === 'completed').length
    const overdue = scoped.filter((assignment) => assignment.status === 'overdue').length
    return {
      format,
      assigned: scoped.length,
      started,
      completed,
      overdue,
      completionRate: scoped.length === 0 ? 0 : Math.round((completed * 100) / scoped.length),
    }
  })

  const exportCsv = async () => {
    setExporting(true)
    try {
      const blob = await downloadTrainingAssignments()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `training-analytics-${new Date().toISOString().slice(0, 10)}.csv`
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      URL.revokeObjectURL(url)
      toast.push('Отчёт по обучению сформирован')
    } catch (error) {
      toast.push(describeError(error))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Metric label="Назначено" value={formatNum(dashboard.totalAssignments)} accent="blue" />
        <Metric label="Завершено" value={formatNum(dashboard.completed)} accent="green" />
        <Metric label="Просрочено" value={formatNum(dashboard.overdue)} accent="amber" />
        <Metric
          label="Бонусы"
          value={
            dashboard.rewardsIssued == null ? 'Нет доступа' : formatKzt(dashboard.rewardsIssued)
          }
          accent="purple"
        />
      </div>
      <section className="card overflow-hidden">
        <div className="hairline flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3">
          <div>
            <h2 className="text-[15px] font-extrabold text-ink-900">Эффективность по форматам</h2>
            <p className="text-[11px] text-ink-500">
              Текущие назначения в доступной области данных
            </p>
          </div>
          {canExport && (
            <Button
              size="sm"
              variant="outline"
              leading={<IconDownload size={15} />}
              disabled={exporting}
              onClick={exportCsv}
            >
              {exporting ? 'Экспорт…' : 'Экспорт CSV'}
            </Button>
          )}
          <TrainingLearningExport mode="assignments" allowed={canExportXlsx} />
        </div>
        <TableScroll>
          <table className="w-full text-[13px]" data-testid="training-analytics-table">
            <thead className="hairline border-b text-left text-[11px] font-bold uppercase text-ink-500">
              <tr>
                <th className="px-5 py-2.5">Формат</th>
                <th className="px-3 py-2.5">Назначено</th>
                <th className="px-3 py-2.5">Начали</th>
                <th className="px-3 py-2.5">Завершили</th>
                <th className="px-3 py-2.5">Просрочили</th>
                <th className="px-5 py-2.5">Завершение</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {rows.map((row) => (
                <tr key={row.format}>
                  <td className="px-5 py-3 font-extrabold text-ink-900">
                    {FORMAT_LABEL[row.format]}
                  </td>
                  <td className="num px-3 py-3">{row.assigned}</td>
                  <td className="num px-3 py-3">{row.started}</td>
                  <td className="num px-3 py-3">{row.completed}</td>
                  <td className="num px-3 py-3">{row.overdue}</td>
                  <td className="px-5 py-3">
                    <div className="flex min-w-[150px] items-center gap-2">
                      <ProgressBar value={row.completionRate} />
                      <span className="num w-10 text-right font-bold">{row.completionRate}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </section>
    </div>
  )
}

function TrainingSettingsTab({ capabilities }: { capabilities?: TrainingCapabilitiesDto }) {
  if (!capabilities) return <LoadingBlock label="Загружаем права доступа…" />
  const permissions = [
    ['Программы и маршруты', capabilities.canManagePrograms],
    ['Назначения и форматы', capabilities.canManageAssignments],
    ['Офлайн-мероприятия', capabilities.canManageEvents],
    ['Посещаемость', capabilities.canMarkAttendance],
    ['Результаты и экзамены', capabilities.canRecordResults],
    ['Формат по умолчанию', capabilities.canManagePreferences],
    ['Бонусы и корректировки', capabilities.canAdjustRewards],
    ['Экспорт отчётов', capabilities.canExport],
  ] as const
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_1fr]">
      <section className="card overflow-hidden">
        <div className="hairline border-b px-5 py-4">
          <h2 className="text-[15px] font-extrabold text-ink-900">Права текущего пользователя</h2>
        </div>
        <div className="divide-y divide-ink-100">
          {permissions.map(([label, allowed]) => (
            <div
              key={label}
              className="flex items-center justify-between gap-3 px-5 py-3 text-[13px]"
            >
              <span className="font-semibold text-ink-700">{label}</span>
              <span className={`chip flex-none ${allowed ? 'chip-green' : 'chip-ink'}`}>
                {allowed ? 'Разрешено' : 'Только просмотр'}
              </span>
            </div>
          ))}
        </div>
      </section>
      <section className="card p-5">
        <h2 className="text-[15px] font-extrabold text-ink-900">Область данных</h2>
        <div className="mt-4 text-[13px] text-ink-700">
          {capabilities.regionalScope.length === 0 ? (
            <span className="chip chip-green">Вся сеть</span>
          ) : (
            <div className="flex flex-wrap gap-2">
              {capabilities.regionalScope.map((region) => (
                <span key={region} className="chip chip-ink">
                  {region}
                </span>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

function CreateCourseModal({
  open,
  onClose,
  canPublish = true,
  canConfigureBonus = true,
}: {
  open: boolean
  onClose: () => void
  canPublish?: boolean
  canConfigureBonus?: boolean
}) {
  const toast = useToast()
  const create = useCreateCourse()
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [bonus, setBonus] = useState('')
  const [status, setStatus] = useState<CourseStatus>('draft')
  const [error, setError] = useState<string | null>(null)
  const submit = () => {
    if (!title.trim()) return setError('Введите название курса')
    if (status === 'published')
      return setError('Сначала создайте курс как черновик и добавьте хотя бы один урок')
    if ((Number(bonus) || 0) !== 0 && !canConfigureBonus)
      return setError('Нет права на настройку бонуса')
    create.mutate(
      {
        title: title.trim(),
        category: category.trim(),
        description: description.trim(),
        bonus: Number(bonus) || 0,
        status,
      },
      {
        onSuccess: () => {
          toast.push('Онлайн-курс создан')
          setTitle('')
          setCategory('')
          setDescription('')
          setBonus('')
          setStatus('draft')
          onClose()
        },
        onError: (requestError) => setError(describeError(requestError)),
      },
    )
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Новый онлайн-курс"
      subtitle="Курс можно включить в одну или несколько программ"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Отмена
          </Button>
          <Button disabled={create.isPending} onClick={submit}>
            Создать
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {error && (
          <div className="rounded-lg bg-surface-danger px-3 py-2 text-[12px] font-semibold text-accent-danger">
            {error}
          </div>
        )}
        <Field label="Название">
          <Input value={title} onChange={(event) => setTitle(event.target.value)} autoFocus />
        </Field>
        <Field label="Категория" optional>
          <Input value={category} onChange={(event) => setCategory(event.target.value)} />
        </Field>
        <Field label="Описание" optional>
          <textarea
            className="inp min-h-24"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Бонус, ₸">
            <Input
              type="number"
              min={0}
              value={bonus}
              disabled={!canConfigureBonus}
              onChange={(event) => setBonus(event.target.value)}
            />
          </Field>
        </div>
        <Field label="Статус">
          <Select
            value={status}
            disabled
            onChange={(value) => setStatus(value as CourseStatus)}
            options={[{ value: 'draft', label: 'Черновик' }]}
          />
          <p className="mt-1 text-[11px] text-ink-500">
            {canPublish
              ? 'Публикация станет доступна после добавления хотя бы одного урока.'
              : 'Публикация доступна пользователю с соответствующим правом.'}
          </p>
        </Field>
      </div>
    </Modal>
  )
}

export function ImportCourseModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean
  onClose: () => void
  onImported: (course: CourseDto) => void
}) {
  const toast = useToast()
  const importCourse = useImportCoursePackage()
  const previewCourse = usePreviewCoursePackage()
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<CoursePackagePreview | null>(null)
  const pending = importCourse.isPending || previewCourse.isPending

  const submit = () => {
    if (!file) return setError('Выберите файл .xlsx или .zip')
    setError(null)
    if (!preview) {
      previewCourse.mutate(file, {
        onSuccess: setPreview,
        onError: (requestError) => setError(describeError(requestError)),
      })
      return
    }
    importCourse.mutate(
      { file, digest: preview.digest },
      {
        onSuccess: ({ course, programId, reused }) => {
          toast.push(
            reused
              ? 'Этот пакет уже импортирован — открыт существующий курс'
              : programId
                ? 'Курс и программа с сертификатом созданы как черновики'
                : 'Курс импортирован как черновик',
          )
          setPreview(null)
          setFile(null)
          onClose()
          onImported(course)
        },
        onError: (requestError) => setError(describeError(requestError)),
      },
    )
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!pending) {
          setPreview(null)
          setFile(null)
          setError(null)
          onClose()
        }
      }}
      title="Импорт курса из Excel или ZIP"
      subtitle="Проверка → предварительный просмотр → черновик"
      width={600}
      footer={
        <>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => {
              setPreview(null)
              setFile(null)
              onClose()
            }}
          >
            Отмена
          </Button>
          <Button leading={<IconUpload size={15} />} disabled={!file || pending} onClick={submit}>
            {pending
              ? 'Проверяем и загружаем…'
              : preview
                ? preview.existingCourseId
                  ? 'Открыть существующий курс'
                  : 'Создать черновик'
                : 'Проверить файл'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg bg-surface-danger px-3 py-2 text-[12px] font-semibold text-accent-danger"
          >
            {error}
          </div>
        )}

        <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4">
          <div className="text-[13px] font-extrabold text-ink-900">Сначала скачайте шаблон</div>
          <div className="mt-1 text-[12px] leading-5 text-ink-600">
            В нём уже есть пример текстового урока и теста. Не меняйте названия листов и столбцов.
          </div>
          <a
            className="btn btn-md btn-outline mt-3 inline-flex w-fit"
            href="/templates/epharm-course-import-template.xlsx"
            download="epharm-course-import-template.xlsx"
          >
            <IconDownload size={15} />
            <span>Скачать шаблон Excel</span>
          </a>
          <a
            className="mt-3 block text-sm font-bold text-teal-700 underline"
            href="/templates/epharm-course-package-example.zip"
            download
          >
            Скачать пример ZIP с материалами
          </a>
        </div>

        <label className="block cursor-pointer rounded-xl border border-dashed border-ink-300 bg-paper-input px-5 py-6 text-center transition hover:border-teal-500 hover:bg-teal-50/40">
          <input
            className="sr-only"
            type="file"
            aria-label="Файл курса"
            disabled={pending}
            accept=".xlsx,.zip,application/zip,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(event) => {
              setError(null)
              setPreview(null)
              setFile(event.target.files?.[0] ?? null)
            }}
          />
          <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-teal-700">
            <IconUpload size={20} />
          </span>
          <span className="mt-3 block text-[13px] font-extrabold text-ink-900">
            {file ? file.name : 'Выбрать Excel или ZIP с материалами'}
          </span>
          <span className="mt-1 block text-[11px] text-ink-500">
            Excel до 2 МБ · ZIP до 60 МБ · распакованный пакет до 120 МБ
          </span>
        </label>

        {preview && (
          <section
            aria-label="Предварительный просмотр курса"
            className="rounded-xl border border-teal-200 bg-teal-50/50 p-4"
          >
            <h3 className="font-extrabold text-ink-900">{preview.title}</h3>
            <p className="mt-1 text-sm text-ink-600">
              Уроков: {preview.lessons.length} · Файлов: {preview.files}
            </p>
            <ol className="mt-3 space-y-2 text-sm text-ink-800">
              {preview.lessons.map((lesson, index) => (
                <li key={lesson.code}>
                  {index + 1}. {lesson.title}
                  {lesson.questions > 0 ? ` · Вопросов: ${lesson.questions}` : ''}
                </li>
              ))}
            </ol>
            {preview.createsProgram && !preview.existingCourseId && (
              <p className="mt-3 text-sm">
                Также будет создана программа с настройками сертификата
                {preview.partner ? ` · ${preview.partner}` : ''}.
              </p>
            )}
            {preview.existingCourseId && (
              <p className="mt-3 font-bold">
                Этот пакет уже загружен. Повторный курс создан не будет.
              </p>
            )}
            <p className="mt-3 text-xs text-ink-600">
              Ничего не публикуется и не назначается автоматически.
            </p>
          </section>
        )}

        <div className="grid gap-2 text-[12px] leading-5 text-ink-600 sm:grid-cols-2">
          <div className="rounded-lg bg-paper-input px-3 py-2">
            <strong className="text-ink-800">Что создаётся:</strong> карточка курса, уроки, тесты и
            правильные ответы.
          </div>
          <div className="rounded-lg bg-paper-input px-3 py-2">
            <strong className="text-ink-800">После импорта:</strong> откроется черновик с
            материалами. Публикация и назначение выполняются отдельно после проверки.
          </div>
        </div>
      </div>
    </Modal>
  )
}

function TableSection({
  children,
  search,
  empty,
  emptyLabel,
}: {
  children: React.ReactNode
  search?: React.ReactNode
  empty: boolean
  emptyLabel: string
}) {
  return (
    <section className="card min-h-[430px] overflow-hidden">
      {search && (
        <div className="hairline flex items-center justify-end border-b px-5 py-3">{search}</div>
      )}
      {empty ? (
        <Empty
          title={emptyLabel}
          body="Данные появятся после создания или назначения обучения"
          icon={<IconLMS size={26} />}
        />
      ) : (
        <div className="scrollbar-thin overflow-auto">{children}</div>
      )}
    </section>
  )
}

function LoadingBlock({ label }: { label: string }) {
  return (
    <div className="card flex min-h-[360px] items-center justify-center text-[13px] font-semibold text-ink-500">
      {label}
    </div>
  )
}

function CompactMetric({
  label,
  value,
  danger = false,
}: {
  label: string
  value: number | string
  danger?: boolean
}) {
  return (
    <div>
      <div className="text-[11px] font-semibold text-ink-500">{label}</div>
      <div
        className={`num mt-1 text-[20px] font-extrabold ${danger ? 'text-accent-danger' : 'text-ink-900'}`}
      >
        {typeof value === 'number' ? formatNum(value) : value}
      </div>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <dt className="text-ink-600">{label}</dt>
      <dd className="num font-extrabold text-ink-900">{value}</dd>
    </div>
  )
}
