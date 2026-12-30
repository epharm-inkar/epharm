import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Button, Empty, HelpTip, PageHeader } from '@/ui'
import { IconEdit, IconLMS, IconPlus, IconUpload } from '@/ui/icons'
import type { TrainingProgramDto } from '@/lib/api-types'
import {
  useCourses,
  useOfflineEvents,
  useTrainingCertificates,
  useTrainingDashboard,
  useTrainingPrograms,
  useTrainingPharmacists,
} from '@/lib/queries/lms'
import { describeError } from '@/lib/describeError'
import { isTrainingReadOnlyRole } from '@/app/accessPolicy'
import { useUiStore } from '@/app/store'
import { useAdministrativeCapabilities } from '@/app/useAdministrativeCapabilities'
import { TrainingReport } from './report/TrainingReport'
import { trainingItem, trainingTabFromSearch, type TrainingTab } from '@/app/trainingNavigation'
import { trainingAllowed, type TrainingActions } from './training-actions'
import { TrainingTabs } from './TrainingTabs'
import { AssignTrainingModal, CreateProgramModal } from './TrainingModals'
import { CourseEditorDrawer } from './CourseEditorDrawer'
import { CertificateEditorModal } from './CertificateEditorModal'
import { CreateCourseModal, ImportCourseModal } from './CourseModals'
import { CourseCards } from './CourseCards'
import { PartnerAccessModal } from './access/PartnerAccessModal'
import { CertificatesSearch } from './CertificatesSearch'

/**
 * «Обучение» after the owner's simplification of 17.12.2026: «Курсы» and «Сертификаты», and since 22.12.2026
 * «Отчёты» instead of the two Excel buttons over all courses (INK-705). A course card holds
 * what used to be the program (settings, bonus, certificate, assignment); the dashboard, offline events,
 * attendance, results, analytics, settings and the AI exam are gone.
 */

const TRAINING_READ_ONLY_HELP =
  'Ваша роль в обучении только смотрит: курсы менять нельзя. Править могут системный администратор и руководитель обучения.'
const LOCKED_STATUSES = ['published', 'scheduled', 'paused']

export default function LMSPage() {
  const exportAccess = useAdministrativeCapabilities()
  const [searchParams, setSearchParams] = useSearchParams()
  const role = useUiStore((state) => state.authedUser?.role)
  const isReadOnly = isTrainingReadOnlyRole(role)
  const tab = trainingTabFromSearch(searchParams)
  const currentSection = trainingItem(tab)
  const setTab = (nextTab: TrainingTab) => {
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('action')
    nextParams.delete('pharmacists')
    if (nextTab === 'courses') nextParams.delete('tab')
    else nextParams.set('tab', nextTab)
    setSearchParams(nextParams)
  }
  const openReport = (program: TrainingProgramDto) =>
    setSearchParams({ tab: 'reports', program: program.id })

  const [courseModalOpen, setCourseModalOpen] = useState(false)
  const [courseImportOpen, setCourseImportOpen] = useState(false)
  const [courseTargetId, setCourseTargetId] = useState<string | null>(null)
  const [settingsTarget, setSettingsTarget] = useState<TrainingProgramDto | null>(null)
  const [openCourseId, setOpenCourseId] = useState<string | null>(null)
  const [assignTarget, setAssignTarget] = useState<TrainingProgramDto | null>(null)
  const [accessTarget, setAccessTarget] = useState<TrainingProgramDto | null>(null)
  const [certificateEditorOpen, setCertificateEditorOpen] = useState(false)

  const dashboardQuery = useTrainingDashboard()
  const programsQuery = useTrainingPrograms()
  const certificatesQuery = useTrainingCertificates()
  const coursesQuery = useCourses()
  // Only the assignment modal needs the roster and the events; they load when it opens.
  const pharmacistsQuery = useTrainingPharmacists({ enabled: assignTarget !== null })
  const eventsQuery = useOfflineEvents({ enabled: assignTarget !== null })

  const dashboard = dashboardQuery.data
  const programs = programsQuery.data ?? []
  const certificates = certificatesQuery.data ?? []
  const courses = coursesQuery.data ?? []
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
  const manage = !!capabilities?.canManagePrograms
  const createProgram = !isReadOnly && allow('programs.create', manage)
  const editProgram = !isReadOnly && allow('programs.edit', manage)
  const publishProgram = allow('programs.publish', true)
  const assignTraining = !isReadOnly && allow('assignments.assign', !!capabilities?.canManageAssignments)
  const createCourse = !isReadOnly && allow('courses.create', manage)
  const importCourse = !isReadOnly && allow('courses.import', manage)
  const canEditSettings = (program: TrainingProgramDto) =>
    editProgram && (!LOCKED_STATUSES.includes(program.status) || publishProgram)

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
        <Button
          variant="outline"
          leading={<IconEdit size={15} />}
          onClick={() => setCertificateEditorOpen(true)}
        >
          Вид сертификата
        </Button>
      )
    }
    return undefined
  })()

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={currentSection.title}
        subtitle={currentSection.subtitle}
        actions={action}
      />

      <div className="card px-3 pt-1 sm:px-5">
        <TrainingTabs value={tab} onChange={setTab} />
      </div>

      {dashboardQuery.isError && !dashboard ? (
        <Empty
          title="Не удалось загрузить обучение"
          body={describeError(dashboardQuery.error)}
          icon={<IconLMS size={28} />}
          action={<Button onClick={() => dashboardQuery.refetch()}>Повторить</Button>}
        />
      ) : tab === 'courses' ? (
        <CourseCards
          courses={courses}
          programs={programs}
          certificates={certificates}
          loading={coursesQuery.isLoading || programsQuery.isLoading}
          canOpenToPharmacists={createProgram}
          canEditSettings={canEditSettings}
          canAssign={assignTraining}
          onOpenLessons={(course) => setCourseTargetId(course.id)}
          onOpenSettings={setSettingsTarget}
          onOpenToPharmacists={(course) => setOpenCourseId(course.id)}
          onAssign={setAssignTarget}
          onOpenReport={openReport}
          canGiveAccess={editProgram}
          onGiveAccess={setAccessTarget}
        />
      ) : tab === 'reports' ? (
        <TrainingReport
          allowed={exportAccess.canExportTrainingAssignments}
          checking={exportAccess.isLoading}
          courses={courses}
          programs={programs}
          loading={coursesQuery.isLoading || programsQuery.isLoading}
        />
      ) : (
        <CertificatesSearch certificates={certificates} loading={certificatesQuery.isLoading} />
      )}

      {openCourseId && createProgram && (
        <CreateProgramModal
          key={`open-${openCourseId}`}
          open
          onClose={() => setOpenCourseId(null)}
          courses={courses}
          initialCourseId={openCourseId}
          canPublish={publishProgram}
          canConfigureBonus={allow('programs.configure_bonus', true)}
          canUpload={allow('programs.upload', true)}
        />
      )}
      {settingsTarget && canEditSettings(settingsTarget) && (
        <CreateProgramModal
          key={`edit-${settingsTarget.id}-${settingsTarget.version}`}
          open
          onClose={() => setSettingsTarget(null)}
          courses={courses}
          program={settingsTarget}
          mode="edit"
          canPublish={publishProgram}
          canConfigureBonus={allow('programs.configure_bonus', true)}
          canUpload={allow('programs.upload', true)}
        />
      )}
      {accessTarget && editProgram && (
        <PartnerAccessModal
          key={`access-${accessTarget.id}`}
          program={accessTarget}
          onClose={() => setAccessTarget(null)}
        />
      )}
      {assignTarget && assignTraining && (
        <AssignTrainingModal
          key={`assign-${assignTarget.id}`}
          open
          onClose={() => setAssignTarget(null)}
          programs={programs.filter((program) => program.status === 'published')}
          events={eventsQuery.data ?? []}
          pharmacists={pharmacistsQuery.data ?? []}
          initialProgramId={assignTarget.id}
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
            (program) => !LOCKED_STATUSES.includes(program.status) || publishProgram,
          )}
          canUpload={allow('programs.upload', true)}
        />
      )}
      <CourseEditorDrawer
        key={courseTargetId ?? 'closed-course-editor'}
        courseId={courseTargetId}
        fallbackCourse={courses.find((course) => course.id === courseTargetId)}
        canManage={manage && !isReadOnly}
        actions={trainingActions}
        onClose={() => setCourseTargetId(null)}
      />
    </div>
  )
}
